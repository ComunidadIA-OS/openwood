import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  FREECAD_CMD_EXE,
  FREECAD_LIB_DIR,
  FREECAD_OUTPUT_DIR,
} from "./generate_drawings.js";

const FREECAD_TIMEOUT_MS = 10 * 60 * 1000;

// Payload Python para freecadcmd.exe (sin GUI). Solo usa modulos no-Gui
// (Part, Import, MeshPart, Mesh). El script termina con sys.exit() para que
// el proceso vuelva sin esperar a un bucle de eventos Qt.
const PY_GENERATE_GLBS = String.raw`
"""OpenWood GLBs payload (autogenerado por generate_glbs.ts, headless)."""
import copy
import glob
import json
import math
import os
import sys
import traceback
import warnings

# Anteponer la lib local de Python (pygltflib y companeros) al sys.path para
# el pipeline single-mesh. La ruta viene del backend en OPENWOOD_LIB_DIR.
_OW_LIB = os.environ.get("OPENWOOD_LIB_DIR", "").strip()
if _OW_LIB and os.path.isdir(_OW_LIB) and _OW_LIB not in sys.path:
    sys.path.insert(0, _OW_LIB)

import FreeCAD
import Import
import Mesh
import MeshPart
import Part

try:
    import numpy as _np
    from pygltflib import (
        GLTF2 as _GLTF2,
        Asset as _GLTFAsset,
        Scene as _GLTFScene,
        Node as _GLTFNode,
        Mesh as _GLTFMesh,
        Primitive as _GLTFPrimitive,
        Attributes as _GLTFAttributes,
        Buffer as _GLTFBuffer,
        BufferView as _GLTFBufferView,
        Accessor as _GLTFAccessor,
        BufferFormat as _GLTFBufferFormat,
        ARRAY_BUFFER as _GLTF_ARRAY_BUFFER,
        ELEMENT_ARRAY_BUFFER as _GLTF_ELEMENT_ARRAY_BUFFER,
        FLOAT as _GLTF_FLOAT,
        UNSIGNED_INT as _GLTF_UNSIGNED_INT,
    )
    _PYGLTF_OK = True
except Exception as _pygltf_err:
    _PYGLTF_OK = False
    _PYGLTF_ERR = str(_pygltf_err)


def log(msg):
    print("[glbs] " + str(msg), flush=True)


# ── Feature application (portado de freecad_generator/feature_generator.py) ──
_FACE_MAP = {
    "top":    ("z", "max"),
    "bottom": ("z", "min"),
    "front":  ("y", "min"),
    "back":   ("y", "max"),
    "left":   ("x", "min"),
    "right":  ("x", "max"),
}
_AXIS_MAP = {"length": "x", "width": "y", "height": "z"}


def _classify_edges(shape):
    bbox = shape.BoundBox
    max_dim = max(bbox.XLength, bbox.YLength, bbox.ZLength)
    min_dim = min(bbox.XLength, bbox.YLength, bbox.ZLength)
    long_threshold = (max_dim + min_dim) / 2
    groups = {"all": [], "long_edges": [], "short_edges": [], "top_edges": [], "bottom_edges": []}
    for i, edge in enumerate(shape.Edges):
        is_linear = isinstance(edge.Curve, (Part.Line, Part.LineSegment))
        z_min = edge.BoundBox.ZMin
        z_max = edge.BoundBox.ZMax
        groups["all"].append(i + 1)
        if is_linear:
            length = edge.Length
            if length >= long_threshold:
                groups["long_edges"].append(i + 1)
            else:
                groups["short_edges"].append(i + 1)
        if abs(z_max - bbox.ZMax) < 0.01:
            groups["top_edges"].append(i + 1)
        elif abs(z_min - bbox.ZMin) < 0.01:
            groups["bottom_edges"].append(i + 1)
    return groups


def _max_safe_radius(shape, edge_group, safety=0.9):
    bb = shape.BoundBox
    L, W, H = bb.XLength, bb.YLength, bb.ZLength
    dims = sorted([L, W, H])
    if edge_group in ("all", "long_edges", "short_edges"):
        return dims[0] / 2 * safety
    if edge_group in ("top_edges", "bottom_edges"):
        return min(L, W) / 2 * safety
    return float("inf")


def _cap_radius(shape, feature, kind):
    key = "radius" if kind == "fillet" else "size"
    requested = float(feature.get(key, 0) or 0)
    edge_group = feature.get("edges", "all")
    max_safe = _max_safe_radius(shape, edge_group)
    if max_safe < 0.5:
        return None, "  " + kind + " WARN: max seguro " + ("%.2f" % max_safe) + " mm, omitido"
    if requested > max_safe:
        return max_safe, "  " + kind + " WARN: " + str(requested) + " capeado a " + ("%.1f" % max_safe)
    return requested, None


def _apply_fillet(shape, feature):
    groups = _classify_edges(shape)
    edge_indices = groups.get(feature.get("edges", "all"), [])
    if not edge_indices:
        return shape
    radius, warn = _cap_radius(shape, feature, "fillet")
    if warn:
        log(warn)
    if radius is None or radius <= 0:
        return shape
    try:
        return shape.makeFillet(radius, [shape.Edges[i - 1] for i in edge_indices])
    except Exception as e:
        log("  fillet ERROR: " + str(e))
        return shape


def _apply_chamfer(shape, feature):
    groups = _classify_edges(shape)
    edge_indices = groups.get(feature.get("edges", "all"), [])
    if not edge_indices:
        return shape
    size, warn = _cap_radius(shape, feature, "chamfer")
    if warn:
        log(warn)
    if size is None or size <= 0:
        return shape
    try:
        return shape.makeChamfer(size, [shape.Edges[i - 1] for i in edge_indices])
    except Exception as e:
        log("  chamfer ERROR: " + str(e))
        return shape


def _apply_hole(shape, feature):
    bbox = shape.BoundBox
    subtype = feature.get("subtype", "through")
    face = feature.get("face", "top")
    diameter = float(feature.get("diameter", 0) or 0)
    depth = float(feature.get("depth", 0) or 0)
    if diameter <= 0:
        return shape
    radius = diameter / 2
    face_config = {
        "bottom": (FreeCAD.Vector(0, 0,  1), bbox.ZMin),
        "top":    (FreeCAD.Vector(0, 0, -1), bbox.ZMax),
        "front":  (FreeCAD.Vector(0,  1, 0), bbox.YMin),
        "back":   (FreeCAD.Vector(0, -1, 0), bbox.YMax),
        "left":   (FreeCAD.Vector( 1, 0, 0), bbox.XMin),
        "right":  (FreeCAD.Vector(-1, 0, 0), bbox.XMax),
    }
    if face not in face_config:
        log("  hole: cara '" + str(face) + "' no reconocida")
        return shape
    direction, face_n = face_config[face]
    hole_depth = depth if subtype == "blind" else max(bbox.XLength, bbox.YLength, bbox.ZLength) * 1.1
    result = shape
    for pos in feature.get("positions", []) or []:
        px = float(pos.get("x", 0) or 0)
        pz = float(pos.get("z", 0) or 0)
        if face in ("bottom", "top"):
            center = FreeCAD.Vector(px, pz, face_n)
        elif face in ("front", "back"):
            center = FreeCAD.Vector(px, face_n, pz)
        else:
            center = FreeCAD.Vector(face_n, px, pz)
        try:
            cyl = Part.makeCylinder(radius, hole_depth, center, direction)
            result = result.cut(cyl)
        except Exception as e:
            log("  hole ERROR en " + str(pos) + ": " + str(e))
    return result


def _apply_angle_cut(shape, feature):
    face = feature.get("face", "top")
    tilts = feature.get("tilts", []) or []
    if face not in _FACE_MAP:
        return shape
    normal_axis, face_end = _FACE_MAP[face]
    bb = shape.BoundBox
    ranges = {"x": (bb.XMin, bb.XMax), "y": (bb.YMin, bb.YMax), "z": (bb.ZMin, bb.ZMax)}
    n_lo, n_hi = ranges[normal_axis]
    n_face = n_hi if face_end == "max" else n_lo
    outward = 1.0 if face_end == "max" else -1.0
    inward = -outward
    in_plane = [a for a in ("x", "y", "z") if a != normal_axis]
    slope = {a: 0.0 for a in in_plane}
    hinge = {a: ranges[a][0] for a in in_plane}
    for tilt in tilts:
        s_axis = _AXIS_MAP.get(tilt.get("axis", "length"))
        if s_axis is None or s_axis == normal_axis:
            continue
        slope[s_axis] = math.tan(math.radians(float(tilt.get("angle", 0) or 0)))
        s_lo, s_hi = ranges[s_axis]
        hinge[s_axis] = s_hi if tilt.get("high_side", "min") == "max" else s_lo
    if all(s == 0.0 for s in slope.values()):
        return shape

    def n_at(coords):
        n = n_face
        for a in in_plane:
            if slope[a] != 0.0:
                lo, hi = ranges[a]
                dist = (coords[a] - lo) if hinge[a] == lo else (hi - coords[a])
                n += inward * slope[a] * dist
        return n

    big = 10.0 * max(bb.XLength, bb.YLength, bb.ZLength)
    margin = 0.01 * max(bb.XLength, bb.YLength, bb.ZLength) + 1.0
    ip1, ip2 = in_plane
    lo1, hi1 = ranges[ip1]
    lo2, hi2 = ranges[ip2]
    corners = [
        {ip1: lo1 - margin, ip2: lo2 - margin},
        {ip1: hi1 + margin, ip2: lo2 - margin},
        {ip1: hi1 + margin, ip2: hi2 + margin},
        {ip1: lo1 - margin, ip2: hi2 + margin},
    ]

    def make_point(coords, n_val):
        c = dict(coords)
        c[normal_axis] = n_val
        return FreeCAD.Vector(c["x"], c["y"], c["z"])

    pts = [make_point(c, n_at(c)) for c in corners]
    pts.append(pts[0])
    out_dir = {"x": 0.0, "y": 0.0, "z": 0.0}
    out_dir[normal_axis] = outward
    extrude_vec = FreeCAD.Vector(out_dir["x"], out_dir["y"], out_dir["z"]) * big
    try:
        tool = Part.Face(Part.makePolygon(pts)).extrude(extrude_vec)
        return shape.cut(tool)
    except Exception as e:
        log("  angle_cut ERROR: " + str(e))
        return shape


def apply_features(shape, features):
    for f in (features or []):
        ftype = f.get("type")
        if ftype == "fillet":
            shape = _apply_fillet(shape, f)
        elif ftype == "chamfer":
            shape = _apply_chamfer(shape, f)
        elif ftype == "hole":
            shape = _apply_hole(shape, f)
        elif ftype == "angle_cut":
            shape = _apply_angle_cut(shape, f)
    return shape


# ── Normalize orientation (portado de utils/normalize_orientation.py) ──
_DIM_OF_AXIS_N = {"x": "length", "y": "width", "z": "height"}
_AXIS_OF_DIM_N = {"length": "x", "width": "y", "height": "z"}
_FACE_TO_AXIS_N = {
    "right":  ("x", +1), "left":   ("x", -1),
    "back":   ("y", +1), "front":  ("y", -1),
    "top":    ("z", +1), "bottom": ("z", -1),
}
_AXIS_TO_FACE_N = {v: k for k, v in _FACE_TO_AXIS_N.items()}
_POSITION_AXES_N = {
    "top": ("x", "y"), "bottom": ("x", "y"),
    "front": ("x", "z"), "back": ("x", "z"),
    "left": ("y", "z"), "right": ("y", "z"),
}


def _compute_mapping(dims):
    items = [
        ("length", float(dims.get("length", 0) or 0)),
        ("height", float(dims.get("height", 0) or 0)),
        ("width",  float(dims.get("width", 0) or 0)),
    ]
    sorted_items = sorted(items, key=lambda kv: -kv[1])
    canonical = ("length", "height", "width")
    return {canon: gem for canon, (gem, _) in zip(canonical, sorted_items)}


def _is_identity(mapping):
    return all(c == g for c, g in mapping.items())


def _inv_mapping(mapping):
    return {g: c for c, g in mapping.items()}


def _remap_face(gem_face, mapping):
    g_axis, sign = _FACE_TO_AXIS_N[gem_face]
    g_dim = _DIM_OF_AXIS_N[g_axis]
    c_dim = _inv_mapping(mapping)[g_dim]
    c_axis = _AXIS_OF_DIM_N[c_dim]
    return _AXIS_TO_FACE_N[(c_axis, sign)]


def _remap_axis(gem_axis_name, mapping):
    return _inv_mapping(mapping)[gem_axis_name]


def _remap_position(gem_face, position, mapping, gem_dims):
    g_x_axis, g_z_axis = _POSITION_AXES_N[gem_face]
    g_normal_axis, g_sign = _FACE_TO_AXIS_N[gem_face]
    g_coords = {}
    g_coords[g_x_axis] = float(position.get("x", 0) or 0)
    g_coords[g_z_axis] = float(position.get("z", 0) or 0)
    g_normal_dim = _DIM_OF_AXIS_N[g_normal_axis]
    g_coords[g_normal_axis] = float(gem_dims.get(g_normal_dim, 0) or 0) if g_sign == +1 else 0
    c_coords = {}
    for c_dim, g_dim in mapping.items():
        c_coords[_AXIS_OF_DIM_N[c_dim]] = g_coords[_AXIS_OF_DIM_N[g_dim]]
    canonical_face = _remap_face(gem_face, mapping)
    c_x_axis, c_z_axis = _POSITION_AXES_N[canonical_face]
    return {"x": c_coords[c_x_axis], "z": c_coords[c_z_axis]}


def _remap_edge_group(group, mapping):
    if group in ("all", "long_edges", "short_edges"):
        return group
    if _inv_mapping(mapping)["height"] == "height":
        return group
    return "all"


def _remap_feature(feature, mapping, gem_dims):
    f = copy.deepcopy(feature)
    ftype = f.get("type")
    if ftype in ("fillet", "chamfer"):
        f["edges"] = _remap_edge_group(f.get("edges", "all"), mapping)
    elif ftype == "hole":
        orig_face = feature.get("face", "top")
        f["face"] = _remap_face(orig_face, mapping)
        f["positions"] = [
            _remap_position(orig_face, pos, mapping, gem_dims)
            for pos in feature.get("positions", []) or []
        ]
    elif ftype == "angle_cut":
        f["face"] = _remap_face(feature.get("face", "top"), mapping)
        f["tilts"] = [
            {
                "axis": _remap_axis(t.get("axis", "length"), mapping),
                "angle": t.get("angle", 0),
                "high_side": t.get("high_side", "min"),
            }
            for t in feature.get("tilts", []) or []
        ]
    return f


def normalize_piece(piece):
    p = copy.deepcopy(piece)
    if p.get("shape") != "box":
        return p
    dims = p.get("dimensions", {}) or {}
    mapping = _compute_mapping(dims)
    if _is_identity(mapping):
        return p
    original = {k: float(dims.get(k, 0) or 0) for k in ("length", "width", "height")}
    p["dimensions"] = {canon: original[gem] for canon, gem in mapping.items()}
    p["original_dimensions"] = original
    p["features"] = [_remap_feature(f, mapping, original) for f in p.get("features", []) or []]
    return p


def build_shape(piece):
    shape_kind = piece.get("shape", "box")
    dims = piece.get("dimensions", {})
    features = piece.get("features", []) or []
    if shape_kind == "cylinder":
        r = float(dims.get("radius", 0)) or 1.0
        h = float(dims.get("height", 0)) or 1.0
        s = Part.makeCylinder(r, h)
        s = apply_features(s, features)
        s.translate(FreeCAD.Vector(0, 0, -h / 2.0))
        return s
    L = float(dims.get("length", 0)) or 1.0
    W = float(dims.get("width", 0)) or 1.0
    H = float(dims.get("height", 0)) or 1.0
    s = Part.makeBox(L, W, H)
    s = apply_features(s, features)
    s.translate(FreeCAD.Vector(-L / 2.0, -W / 2.0, -H / 2.0))
    return s


_GLB_MIN_BYTES = 800   # un .glb sin mesh ronda 100-400 B; con mesh real, >>1KB


# ── Pipeline single-mesh con pygltflib (portado de glb_exporter.py) ─────
# FreeCAD exporta el .gltf con una primitive por cada CARA del BRep (p.ej.
# un asiento con un hole sale con 15+ primitives). Los visores lo ven como
# un parent vacio con muchos hijos. Aqui post-procesamos el .gltf nativo
# para fusionar todas las primitives en una sola y guardar como .glb.

_GLTF_DTYPE_MAP = {
    5120: "int8", 5121: "uint8",
    5122: "int16", 5123: "uint16",
    5125: "uint32", 5126: "float32",
}
_GLTF_COMP_COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def _cleanup_intermediates(gltf_path):
    base_dir = os.path.dirname(gltf_path) or "."
    base_name = os.path.splitext(os.path.basename(gltf_path))[0]
    for pattern in (
        os.path.join(base_dir, base_name + ".gltf"),
        os.path.join(base_dir, base_name + ".bin*"),
    ):
        for p in glob.glob(pattern):
            try:
                os.remove(p)
            except OSError:
                pass


def _read_accessor(gltf, blob, accessor_idx):
    acc = gltf.accessors[accessor_idx]
    bv = gltf.bufferViews[acc.bufferView]
    dtype = _np.dtype(_GLTF_DTYPE_MAP[acc.componentType])
    n_comp = _GLTF_COMP_COUNT[acc.type]
    offset = (bv.byteOffset or 0) + (acc.byteOffset or 0)
    n_bytes = acc.count * n_comp * dtype.itemsize
    raw = blob[offset:offset + n_bytes]
    arr = _np.frombuffer(raw, dtype=dtype)
    if n_comp > 1:
        arr = arr.reshape(acc.count, n_comp)
    return arr.copy()


def _merge_primitives(src, blob):
    all_prims = []
    for mesh in src.meshes:
        all_prims.extend(mesh.primitives)
    if not all_prims:
        raise RuntimeError("Source glTF no tiene primitives")

    first_attrs = all_prims[0].attributes
    has_normal  = getattr(first_attrs, "NORMAL", None) is not None
    has_tangent = getattr(first_attrs, "TANGENT", None) is not None
    has_uv      = getattr(first_attrs, "TEXCOORD_0", None) is not None

    positions, normals, tangents, uvs, indices = [], [], [], [], []
    vertex_offset = 0
    for prim in all_prims:
        attrs = prim.attributes
        pos = _read_accessor(src, blob, attrs.POSITION)
        positions.append(pos)
        if has_normal:
            normals.append(_read_accessor(src, blob, attrs.NORMAL))
        if has_tangent:
            tangents.append(_read_accessor(src, blob, attrs.TANGENT))
        if has_uv:
            uvs.append(_read_accessor(src, blob, attrs.TEXCOORD_0))
        if prim.indices is not None:
            idx = _read_accessor(src, blob, prim.indices).astype(_np.uint32)
        else:
            idx = _np.arange(len(pos), dtype=_np.uint32)
        indices.append(idx + vertex_offset)
        vertex_offset += len(pos)

    return (
        _np.concatenate(positions, axis=0).astype(_np.float32),
        _np.concatenate(normals,   axis=0).astype(_np.float32) if has_normal  else None,
        _np.concatenate(tangents,  axis=0).astype(_np.float32) if has_tangent else None,
        _np.concatenate(uvs,       axis=0).astype(_np.float32) if has_uv      else None,
        _np.concatenate(indices,   axis=0).astype(_np.uint32),
    )


def _build_single_mesh_gltf(name, positions, normals, tangents, uvs, indices):
    binary_parts, buffer_views, accessors = [], [], []

    def _add_attr(arr, target, dtype_str):
        offset = sum(len(p) for p in binary_parts)
        data = arr.astype(dtype_str).tobytes()
        byte_len = len(data)
        pad = (4 - byte_len % 4) % 4
        binary_parts.append(data + b"\x00" * pad)
        bv_idx = len(buffer_views)
        buffer_views.append(_GLTFBufferView(
            buffer=0, byteOffset=offset, byteLength=byte_len, target=target,
        ))
        return bv_idx

    pos_bv = _add_attr(positions, _GLTF_ARRAY_BUFFER, "float32")
    accessors.append(_GLTFAccessor(
        bufferView=pos_bv, componentType=_GLTF_FLOAT, count=len(positions),
        type="VEC3",
        min=positions.min(axis=0).tolist(), max=positions.max(axis=0).tolist(),
    ))
    pos_acc = len(accessors) - 1

    norm_acc = tan_acc = uv_acc = None
    if normals is not None:
        accessors.append(_GLTFAccessor(
            bufferView=_add_attr(normals, _GLTF_ARRAY_BUFFER, "float32"),
            componentType=_GLTF_FLOAT, count=len(normals), type="VEC3",
        ))
        norm_acc = len(accessors) - 1
    if tangents is not None:
        accessors.append(_GLTFAccessor(
            bufferView=_add_attr(tangents, _GLTF_ARRAY_BUFFER, "float32"),
            componentType=_GLTF_FLOAT, count=len(tangents), type="VEC4",
        ))
        tan_acc = len(accessors) - 1
    if uvs is not None:
        accessors.append(_GLTFAccessor(
            bufferView=_add_attr(uvs, _GLTF_ARRAY_BUFFER, "float32"),
            componentType=_GLTF_FLOAT, count=len(uvs), type="VEC2",
        ))
        uv_acc = len(accessors) - 1

    accessors.append(_GLTFAccessor(
        bufferView=_add_attr(indices, _GLTF_ELEMENT_ARRAY_BUFFER, "uint32"),
        componentType=_GLTF_UNSIGNED_INT, count=len(indices), type="SCALAR",
    ))
    idx_acc = len(accessors) - 1

    attrs = _GLTFAttributes(POSITION=pos_acc)
    if norm_acc is not None: attrs.NORMAL = norm_acc
    if tan_acc  is not None: attrs.TANGENT = tan_acc
    if uv_acc   is not None: attrs.TEXCOORD_0 = uv_acc

    binary_blob = b"".join(binary_parts)
    gltf = _GLTF2()
    gltf.asset       = _GLTFAsset(version="2.0", generator="OpenWood")
    gltf.buffers     = [_GLTFBuffer(byteLength=len(binary_blob))]
    gltf.bufferViews = buffer_views
    gltf.accessors   = accessors
    gltf.meshes = [_GLTFMesh(
        name=name,
        primitives=[_GLTFPrimitive(attributes=attrs, indices=idx_acc)],
    )]
    gltf.nodes  = [_GLTFNode(name=name, mesh=0)]
    gltf.scenes = [_GLTFScene(nodes=[0])]
    gltf.scene  = 0
    gltf.set_binary_blob(binary_blob)
    return gltf


def export_piece_glb_singlemesh(part_obj, glb_path):
    """Pipeline single-mesh: Import.export -> .gltf, fusionar primitives, .glb."""
    if not _PYGLTF_OK:
        raise RuntimeError("pygltflib no disponible: " + _PYGLTF_ERR)

    base, _ = os.path.splitext(glb_path)
    gltf_path = base + ".gltf"
    _cleanup_intermediates(gltf_path)

    Import.export([part_obj], gltf_path)
    if not os.path.exists(gltf_path):
        raise RuntimeError("FreeCAD no genero el .gltf: " + gltf_path)

    n_prims = 0
    try:
        src = _GLTF2().load(gltf_path)
        with warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message=r".*orphaned since data is now in the GLTF object.*",
                category=UserWarning,
            )
            src.convert_buffers(_GLTFBufferFormat.BINARYBLOB)
        blob = src.binary_blob()
        if blob is None:
            raise RuntimeError("pygltflib no consolido el binary blob")

        n_prims = sum(len(m.primitives) for m in src.meshes)
        pos, norm, tan, uv, indices = _merge_primitives(src, blob)
        merged = _build_single_mesh_gltf(
            part_obj.Label, pos, norm, tan, uv, indices,
        )
        merged.save_binary(glb_path)
    finally:
        _cleanup_intermediates(gltf_path)

    if not os.path.exists(glb_path) or os.path.getsize(glb_path) < _GLB_MIN_BYTES:
        raise RuntimeError("single-mesh .glb sospechosamente pequeno o ausente")
    log("  fusionadas " + str(n_prims) + " primitives -> 1")
    return glb_path


def export_piece_glb(piece, output_dir):
    piece_id = piece["piece_id"]
    log("export " + piece_id)
    doc = FreeCAD.newDocument(piece_id)
    try:
        shape = build_shape(piece)
        part_obj = doc.addObject("Part::Feature", piece_id.replace("-", "_"))
        part_obj.Shape = shape
        part_obj.Label = piece.get("name", piece_id)
        doc.recompute()

        # En freecadcmd.exe (sin GUI) Part::Feature no se tesela solo, asi que el
        # exportador de glTF (RWGltf_CafWriter) escribe un .glb sin geometria
        # ("skipped node without triangulation data"). Forzamos la tesselacion
        # explicita en el shape para que el writer encuentre los triangulos.
        try:
            part_obj.Shape.tessellate(0.5)
        except Exception as e:
            log("  tessellate WARN: " + str(e))

        glb_path = os.path.join(output_dir, piece_id + ".glb")

        if _PYGLTF_OK:
            try:
                export_piece_glb_singlemesh(part_obj, glb_path)
                log("  -> " + glb_path)
                return glb_path
            except Exception as e:
                log("  single-mesh pipeline fallo: " + str(e))

        try:
            Import.export([part_obj], glb_path)
            if os.path.isfile(glb_path) and os.path.getsize(glb_path) > _GLB_MIN_BYTES:
                log("  -> " + glb_path + " (multi-primitive)")
                return glb_path
            log("  Import.export produjo .glb vacio, fallback a mesh")
        except Exception as e:
            log("  Import.export fallo: " + str(e))

        mesh = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.5, AngularDeflection=0.5)
        mesh_obj = doc.addObject("Mesh::Feature", piece_id.replace("-", "_") + "_mesh")
        mesh_obj.Mesh = mesh
        Mesh.export([mesh_obj], glb_path)
        if not os.path.isfile(glb_path) or os.path.getsize(glb_path) < _GLB_MIN_BYTES:
            raise RuntimeError("GLB no generado (fallback mesh tambien fallo)")
        log("  -> " + glb_path + " (fallback mesh)")
        return glb_path
    finally:
        try:
            FreeCAD.closeDocument(doc.Name)
        except Exception:
            pass


def run():
    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path or not os.path.isfile(json_path):
        raise RuntimeError("OPENWOOD_JSON invalido: " + repr(json_path))
    output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "").strip()
    if not output_root:
        raise RuntimeError("OPENWOOD_OUTPUT_DIR no definido")

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    data["pieces"] = [normalize_piece(p) for p in data.get("pieces", [])]
    furniture_id = data["furniture_id"]
    pieces = [p for p in data.get("pieces", []) if p.get("shape") in ("box", "cylinder")]
    output_dir = os.path.join(output_root, furniture_id)
    os.makedirs(output_dir, exist_ok=True)
    log("Piezas: " + str(len(pieces)) + " -> " + output_dir)

    ok = 0
    failed = []
    for piece in pieces:
        try:
            export_piece_glb(piece, output_dir)
            ok += 1
        except Exception as e:
            log("  ERROR " + str(piece.get("piece_id")) + ": " + str(e))
            traceback.print_exc()
            failed.append(piece.get("piece_id"))

    with open(os.path.join(output_dir, "_done.flag"), "w", encoding="utf-8") as f:
        f.write("ok=" + str(ok) + "\nfailed=" + ",".join(failed or []) + "\n")
    log("OK " + str(ok) + "/" + str(len(pieces)))


try:
    run()
except Exception:
    print("[glbs] ERROR", flush=True)
    traceback.print_exc()
    try:
        output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "")
        json_path = os.environ.get("OPENWOOD_JSON", "")
        if output_root and json_path and os.path.isfile(json_path):
            with open(json_path, "r", encoding="utf-8") as f:
                fid = json.load(f).get("furniture_id", "_unknown")
            od = os.path.join(output_root, fid)
            os.makedirs(od, exist_ok=True)
            with open(os.path.join(od, "_error.flag"), "w", encoding="utf-8") as f:
                f.write(traceback.format_exc())
    except Exception:
        pass
    sys.exit(1)

sys.exit(0)
`;

export type GlbsJob = {
  furnitureId: string;
  payload: Record<string, unknown>;
};

export async function generateGlbs(
  job: GlbsJob,
): Promise<{ outputDir: string; piezas: string[] }> {
  const jobsDir = join(FREECAD_OUTPUT_DIR, "_jobs");
  mkdirSync(jobsDir, { recursive: true });
  const stamp = Date.now();
  const jsonPath = join(jobsDir, `glbs-${stamp}.json`);
  const scriptPath = join(jobsDir, `glbs-${stamp}.py`);

  writeFileSync(jsonPath, JSON.stringify(job.payload, null, 2), "utf-8");
  writeFileSync(scriptPath, PY_GENERATE_GLBS, "utf-8");

  const outputDir = join(FREECAD_OUTPUT_DIR, job.furnitureId);
  mkdirSync(outputDir, { recursive: true });

  await runFreeCADHeadless(scriptPath, {
    OPENWOOD_JSON: jsonPath,
    OPENWOOD_OUTPUT_DIR: FREECAD_OUTPUT_DIR,
    OPENWOOD_LIB_DIR: FREECAD_LIB_DIR,
  });

  const errorFlag = join(outputDir, "_error.flag");
  if (existsSync(errorFlag)) {
    const err = readFileSync(errorFlag, "utf-8");
    throw new Error(`FreeCAD reporto error: ${err.split("\n").slice(-3).join(" ")}`);
  }
  const doneFlag = join(outputDir, "_done.flag");
  if (!existsSync(doneFlag)) throw new Error("FreeCAD termino sin marker _done.flag");

  const pieces = (job.payload.pieces ?? []) as Array<{ piece_id: string }>;
  const piezas = pieces
    .map((p) => p.piece_id)
    .filter((id) => existsSync(join(outputDir, `${id}.glb`)));

  return { outputDir, piezas };
}

function runFreeCADHeadless(scriptPath: string, env: Record<string, string>): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(FREECAD_CMD_EXE, [scriptPath], {
      env: { ...process.env, ...env },
      windowsHide: true,
    });

    let lastError = "";
    proc.stdout.on("data", (d: Buffer) => {
      if (process.env.OPENWOOD_VERBOSE) process.stdout.write(d.toString("utf-8"));
    });
    proc.stderr.on("data", (d: Buffer) => {
      const txt = d.toString("utf-8");
      lastError = txt;
      if (process.env.OPENWOOD_VERBOSE) process.stderr.write(txt);
    });

    const killTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        /* noop */
      }
      rejectPromise(new Error(`freecadcmd excedio ${FREECAD_TIMEOUT_MS / 1000}s`));
    }, FREECAD_TIMEOUT_MS);

    proc.on("error", (err) => {
      clearTimeout(killTimer);
      rejectPromise(
        new Error(
          `No se pudo lanzar freecadcmd en ${FREECAD_CMD_EXE}: ${err.message}. ` +
            `Define FREECAD_CMD_EXE en .env si esta en otra ruta.`,
        ),
      );
    });

    proc.on("close", (code) => {
      clearTimeout(killTimer);
      if (code === 0 || code === null) resolvePromise();
      else
        rejectPromise(new Error(`freecadcmd termino con codigo ${code}: ${lastError.slice(-200)}`));
    });
  });
}
