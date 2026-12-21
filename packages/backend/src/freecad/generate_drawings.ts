import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { DATA_DIR } from "../db/client.js";

const _MODULE_DIR = dirname(fileURLToPath(import.meta.url));

// Resolver de assets relativos al backend. En dev (tsx) el modulo vive en
// packages/backend/src/freecad/, asi que sube 2 niveles. En el bundle CJS
// vive en build/backend/, asi que sube solo 1. Probamos ambas y devolvemos
// la primera que existe (o la de dev si ninguna, para que el error sea
// claro al usarla).
function _resolveBackendAsset(...segments: string[]): string {
  const devPath = join(_MODULE_DIR, "..", "..", ...segments);
  if (existsSync(devPath)) return devPath;
  const bundlePath = join(_MODULE_DIR, "..", ...segments);
  if (existsSync(bundlePath)) return bundlePath;
  return devPath;
}

// Plantilla A4 landscape ISO5457 con marco + cajetin. Copiada del proyecto
// antiguo a packages/backend/freecad_assets/ para poder versionarla y editar
// etiquetas del cajetin sin tocar los SVGs del sistema FreeCAD.
const FREECAD_TEMPLATE_PATH = _resolveBackendAsset(
  "freecad_assets",
  "A4_Landscape_ISO5457_minimal.svg",
);

// Carpeta con dependencias Python (pypdf para merge PDFs, pygltflib para GLBs).
// Se pasa via OPENWOOD_LIB_DIR y el Python embebido la antepone a sys.path.
export const FREECAD_LIB_DIR = _resolveBackendAsset("freecad_lib");

const DEFAULT_FREECAD = process.platform === "darwin"
  ? "/Applications/FreeCAD.app/Contents/Resources/bin/freecad"
  : "C:\\Program Files\\FreeCAD 1.1\\bin\\freecad.exe";
export const FREECAD_EXE = process.env.FREECAD_EXE || DEFAULT_FREECAD;

// Version headless (sin GUI) — sirve para los GLBs porque no usan modulos Gui.
// Para planos seguimos usando la GUI porque TechDrawGui.exportPageAsPdf solo
// existe alli.
export const FREECAD_CMD_EXE =
  process.env.FREECAD_CMD_EXE ||
  (process.platform === "darwin"
    ? FREECAD_EXE.replace(/\/freecad$/i, "/freecadcmd")
    : FREECAD_EXE.replace(/freecad\.exe$/i, "freecadcmd.exe"));
export const FREECAD_OUTPUT_DIR =
  process.env.OPENWOOD_OUTPUT_DIR || join(DATA_DIR, "freecad");
mkdirSync(FREECAD_OUTPUT_DIR, { recursive: true });

const FREECAD_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Payload Python que FreeCAD ejecuta. La orquestacion (esta TS) lo escribe a
 * un fichero temporal y lanza freecad.exe con esa ruta. El payload lee el JSON
 * desde OPENWOOD_JSON y produce un PDF combinado en OPENWOOD_PDF_PATH.
 */
const PY_GENERATE_DRAWINGS = String.raw`
"""OpenWood drawings payload (autogenerado por generate_drawings.ts)."""
import copy
import json
import math
import os
import sys
import traceback

# Anteponer la lib local de Python (pypdf, etc.) al sys.path.
_OW_LIB = os.environ.get("OPENWOOD_LIB_DIR", "").strip()
if _OW_LIB and os.path.isdir(_OW_LIB) and _OW_LIB not in sys.path:
    sys.path.insert(0, _OW_LIB)

import FreeCAD
import FreeCADGui  # noqa: F401  enable Gui-only modules

try:
    from PySide2 import QtCore
    from PySide2.QtWidgets import QApplication
except ImportError:
    from PySide6 import QtCore
    from PySide6.QtWidgets import QApplication

import Part
import TechDraw
import TechDrawGui


# Layout A4 landscape ISO5457 minimal (mm en coords TechDraw, Y arriba).
# El cajetin ocupa la esquina inferior-derecha (x=107..287, y=10..46), asi
# que las zonas utiles para vistas estan ENCIMA del cajetin.
PAGE_W = 297.0
PAGE_H = 210.0
ORTHO_X_MIN, ORTHO_X_MAX = 20.0,  180.0
ORTHO_Y_MIN, ORTHO_Y_MAX = 50.0,  198.0
ISO_X_MIN,   ISO_X_MAX   = 185.0, 287.0
ISO_Y_MIN,   ISO_Y_MAX   = 50.0,  198.0
GROUP_GAP = 20.0   # hueco inter-vistas por defecto de DrawProjGroup
SAFETY    = 8.0    # margen extra dentro de cada zona
DIM_MARGIN = 15.0  # separacion entre la vista y la cota


def log(msg):
    print("[planos] " + str(msg), flush=True)


def find_template():
    # Prioridad: plantilla personalizada del backend (con cajetin ya etiquetado).
    custom = os.environ.get("OPENWOOD_TEMPLATE", "").strip()
    log("OPENWOOD_TEMPLATE=" + repr(custom))
    if custom and os.path.isfile(custom):
        log("usando plantilla personalizada")
        return custom
    if custom:
        log("WARN: OPENWOOD_TEMPLATE no existe en disco")
    # Fallback: plantillas del sistema FreeCAD (sin cajetin etiquetado).
    candidates = [
        "A4_Landscape_ISO5457.svg",
        "A4_Landscape_ISO7200TD.svg",
        "Default_Template_A4_Landscape.svg",
        "A4_Landscape_blank.svg",
    ]
    try:
        base = FreeCAD.getResourceDir()
    except Exception:
        base = ""
    if not base:
        return None
    template_dir = os.path.join(base, "Mod", "TechDraw", "Templates")
    if not os.path.isdir(template_dir):
        return None
    for name in candidates:
        path = os.path.join(template_dir, name)
        if os.path.isfile(path):
            return path
    for fname in os.listdir(template_dir):
        if "landscape" in fname.lower() and fname.lower().endswith(".svg"):
            return os.path.join(template_dir, fname)
    return None


def wait_for_view(view, timeout_s=15.0):
    app = QApplication.instance()
    timer = QtCore.QElapsedTimer()
    timer.start()
    while timer.elapsed() / 1000.0 < timeout_s:
        try:
            edges = view.getVisibleEdges() if hasattr(view, "getVisibleEdges") else None
            if edges is not None and len(edges) > 0:
                return True
        except Exception:
            pass
        if app:
            app.processEvents()
        QtCore.QThread.msleep(50)
    return False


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


# ── Escalas (portado de freecad_generator/drawings/views.py) ───────────────
def pick_ortho_scale(bbox):
    """Escala estandar para que el grupo Front+Top+Right (primer angulo) quepa
    en la zona izquierda, incluyendo el GROUP_GAP inter-vistas."""
    L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength
    if L <= 0 or W <= 0 or H <= 0:
        return 1.0
    avail_w = (ORTHO_X_MAX - ORTHO_X_MIN) - GROUP_GAP - 2 * SAFETY
    avail_h = (ORTHO_Y_MAX - ORTHO_Y_MIN) - GROUP_GAP - 2 * SAFETY
    raw = min(avail_w / (L + W), avail_h / (H + W))
    for s in (2.0, 1.0, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01):
        if s <= raw:
            return s
    return 0.01


def pick_iso_scale(bbox):
    """Escala independiente para la isometrica (la zona es mas estrecha)."""
    L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength
    if L <= 0 or W <= 0 or H <= 0:
        return 1.0
    avail_w = (ISO_X_MAX - ISO_X_MIN) - 2 * SAFETY
    avail_h = (ISO_Y_MAX - ISO_Y_MIN) - 2 * SAFETY
    iso_w = 0.9 * (L + W)         # ancho proyectado ~ (L+W)*cos30
    iso_h = H + 0.6 * (L + W)     # alto proyectado ~ H + (L+W)*sin30
    raw = min(avail_w / iso_w, avail_h / iso_h)
    for s in (2.0, 1.0, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01):
        if s <= raw:
            return s
    return 0.01


# ── Cotas generales (portado de freecad_generator/drawings/dimensions.py) ──
def _process_events():
    app = QApplication.instance()
    if app:
        app.processEvents()


def _wait_for_visible_edges(view, timeout_s=15.0):
    """HLR es asincrono. Espera a que las aristas visibles esten disponibles."""
    timer = QtCore.QElapsedTimer()
    timer.start()
    while timer.elapsed() / 1000.0 < timeout_s:
        try:
            edges = view.getVisibleEdges()
            if edges:
                return edges
        except Exception:
            pass
        _process_events()
        QtCore.QThread.msleep(50)
    try:
        return view.getVisibleEdges()
    except Exception:
        return []


def _view_bbox(edges):
    xs, ys = [], []
    for e in edges:
        for v in e.Vertexes:
            xs.append(v.Point.x)
            ys.append(v.Point.y)
    if not xs:
        return 0.0, 0.0, 0.0, 0.0
    return min(xs), max(xs), min(ys), max(ys)


def _proj_item(proj, proj_type):
    for v in getattr(proj, "Views", []):
        if getattr(v, "Type", None) == proj_type:
            return v
    return None


def _extent_dim(doc, page, view, direction, x, y, format_spec=None):
    """direction: 0 = horizontal, 1 = vertical. Mide la extension TOTAL de la
    vista (no elige aristas concretas, robusto en piezas con cortes)."""
    dim = TechDraw.makeExtentDim(view, [], direction)
    if dim.Name not in [v.Name for v in page.Views]:
        page.addView(dim)
    dim.X = x
    dim.Y = y
    if format_spec is not None:
        dim.FormatSpec = format_spec
    dim.touch()
    return dim


def add_dimensions(doc, page, proj, piece):
    """Cotas de extension generales para box / cylinder.
    box      -> largo (encima alzado), alto (derecha alzado), ancho (derecha planta)
    cylinder -> diametro (encima, con simbolo ⌀) y altura (derecha) del alzado
    """
    shape_type = piece.get("shape", "box")
    dims_added = []
    front = proj.Anchor
    top = _proj_item(proj, "Top")

    front_edges = _wait_for_visible_edges(front)
    fxmin, fxmax, fymin, fymax = _view_bbox(front_edges)
    fcx, fcy = (fxmin + fxmax) / 2, (fymin + fymax) / 2

    horiz_fmt = "⌀%.0f" if shape_type == "cylinder" else None
    if shape_type in ("box", "cylinder"):
        dims_added.append(_extent_dim(doc, page, front, 0, fcx, fymax + DIM_MARGIN, format_spec=horiz_fmt))
        dims_added.append(_extent_dim(doc, page, front, 1, fxmax + DIM_MARGIN, fcy))

    if shape_type == "box" and top is not None:
        top_edges = _wait_for_visible_edges(top)
        txmin, txmax, tymin, tymax = _view_bbox(top_edges)
        dims_added.append(_extent_dim(doc, page, top, 1, txmax + DIM_MARGIN, (tymin + tymax) / 2))

    doc.recompute()
    _process_events()
    log("  cotas anadidas: " + str(len(dims_added)))
    return dims_added


# ── Cajetin (portado de freecad_generator/drawings/title_block.py) ─────────
def _fmt_scale(scale):
    if not scale or scale <= 0:
        return ""
    if scale >= 1.0:
        return str(round(scale)) + " : 1"
    return "1 : " + str(round(1 / scale))


# ── Feature annotations (portado de drawings/feature_annotations.py) ──
# Cara canonica -> tipo de vista del ProjGroup que muestra el circulo del
# agujero como circulo. La cara opuesta proyecta al mismo plano.
_FACE_TO_VIEW = {
    "top":    "Top",
    "bottom": "Top",
    "front":  "Front",
    "back":   "Front",
    "left":   "Right",
    "right":  "Right",
}
_RADIUS_TOL = 0.5   # tolerancia (mm en papel) para matchear el circulo


def _get_view(proj, view_type):
    if view_type == "Front":
        return proj.Anchor
    return _proj_item(proj, view_type)


def _safe_curve(edge):
    """edge.Curve lanza TypeError para algunas aristas generadas por booleanas
    (cortes de hole). Envuelto para no romper."""
    try:
        return edge.Curve
    except Exception:
        return None


def _edge_radius(edge):
    curve = _safe_curve(edge)
    if curve is not None:
        cname = type(curve).__name__
        if cname == "Circle":
            return curve.Radius
        if cname == "Ellipse":
            try:
                if abs(curve.MajorRadius - curve.MinorRadius) < 0.01:
                    return curve.MajorRadius
            except Exception:
                pass
    try:
        if not edge.Closed or edge.Length <= 0:
            return None
        r = edge.Length / (2 * math.pi)
        bb = edge.BoundBox
        dims = sorted([bb.XLength, bb.YLength, bb.ZLength], reverse=True)
        if (abs(dims[0] - 2 * r) < 0.1
                and abs(dims[1] - 2 * r) < 0.1
                and dims[2] < 0.1):
            return r
    except Exception:
        return None
    return None


def _find_circle_0based(view, expected_radius_2d, tol=_RADIUS_TOL):
    """References2D usa Edge<N> con N 0-BASED — el indice devuelto va directo."""
    for idx, edge in enumerate(view.getVisibleEdges()):
        r = _edge_radius(edge)
        if r is None:
            continue
        if abs(r - expected_radius_2d) <= tol:
            return idx, edge
    return None, None


def annotate_hole(doc, page, proj, piece, feature, ortho_scale):
    face = feature.get("face", "top")
    diameter = float(feature.get("diameter", 0) or 0)
    subtype = feature.get("subtype", "through")
    positions = feature.get("positions", []) or []
    n = len(positions)
    if diameter <= 0 or n == 0:
        return []
    view_type = _FACE_TO_VIEW.get(face)
    if view_type is None:
        return []
    view = _get_view(proj, view_type)
    if view is None:
        return []
    _wait_for_visible_edges(view)

    expected_radius_2d = diameter / 2 * ortho_scale
    idx_0based, circle_edge = _find_circle_0based(view, expected_radius_2d)
    if circle_edge is None:
        log("  hole " + face + " D" + str(diameter) + ": circulo no localizado en " + view_type)
        return []

    bb = circle_edge.BoundBox
    cx_paper = (bb.XMin + bb.XMax) / 2
    cy_paper = (bb.YMin + bb.YMax) / 2
    r_paper  = circle_edge.Length / (2 * math.pi)
    inv_scale = 1.0 / float(ortho_scale)
    cx_world = cx_paper * inv_scale
    cy_world = cy_paper * inv_scale
    r_world  = diameter / 2

    added = []
    # Cruz centerline (dashed) — coords WORLD pre-scale
    arm_world = r_world * 1.4
    try:
        tag_h = view.makeCosmeticLine(
            FreeCAD.Vector(cx_world - arm_world, cy_world, 0),
            FreeCAD.Vector(cx_world + arm_world, cy_world, 0),
        )
        tag_v = view.makeCosmeticLine(
            FreeCAD.Vector(cx_world, cy_world - arm_world, 0),
            FreeCAD.Vector(cx_world, cy_world + arm_world, 0),
        )
        for tag in (tag_h, tag_v):
            ce = view.getCosmeticEdge(tag)
            if ce is not None:
                fmt = dict(ce.Format)
                fmt["style"] = 2
                fmt["weight"] = 0.25
                ce.Format = fmt
        added.extend([tag_h, tag_v])
    except Exception as e:
        log("  hole " + face + ": cruz fallo: " + str(e))

    # Cota de diametro nativa — coords PAPER post-scale
    try:
        dim = doc.addObject("TechDraw::DrawViewDimension", "Dim_hole_" + face)
        dim.Type = "Diameter"
        dim.References2D = [(view, "Edge" + str(idx_0based))]
        offset_paper = max(r_paper * 2.5, 25.0)
        dim.X = cx_paper + offset_paper * math.cos(math.radians(45))
        dim.Y = cy_paper + offset_paper * math.sin(math.radians(45))
        prefix = (str(n) + "× ") if n > 1 else ""
        if subtype == "through":
            suffix = " PASANTE"
        else:
            depth = float(feature.get("depth", 0) or 0)
            suffix = " ↧" + str(int(round(depth)))
        dim.FormatSpec = prefix + "⌀%.0w" + suffix
        page.addView(dim)
        added.append(dim)
        log("  hole " + face + " D" + str(int(diameter)) + " (" + subtype + ", " + str(n) + "x)")
    except Exception as e:
        log("  hole " + face + ": dim fallo: " + str(e))
    return added


def _vertex_index_for_point(view, pt, tol=0.01):
    for i, vp in enumerate(view.getVisibleVertexes()):
        if abs(vp.x - pt.x) < tol and abs(vp.y - pt.y) < tol:
            return i
    return None


def annotate_angle_cut(doc, page, proj, piece, feature, ortho_scale):
    face = feature.get("face", "right")
    tilts = feature.get("tilts", []) or []
    if len(tilts) != 1:
        return []
    tilt = tilts[0]
    axis      = tilt.get("axis", "height")
    angle_deg = float(tilt.get("angle", 0) or 0)
    high_side = tilt.get("high_side", "min")
    # MVP: solo right/left + height (Front view). Otras combinaciones TODO.
    if not (face in ("right", "left") and axis == "height"):
        return []
    view = _get_view(proj, "Front")
    if view is None:
        return []
    _wait_for_visible_edges(view)

    # Encontrar tilted edges (silueta inclinada)
    tilted_edges = []
    for idx, edge in enumerate(view.getVisibleEdges()):
        if edge.Closed:
            continue
        verts = edge.Vertexes
        if len(verts) < 2:
            continue
        p1, p2 = verts[0].Point, verts[-1].Point
        dx, dy = p2.x - p1.x, p2.y - p1.y
        if abs(dx) > 0.001 and abs(dy) > 0.001:
            mid_x = (p1.x + p2.x) / 2
            tilted_edges.append((idx, edge, mid_x, p1, p2))
    if not tilted_edges:
        return []
    if face == "right":
        tilted_edges.sort(key=lambda t: -t[2])
    else:
        tilted_edges.sort(key=lambda t: t[2])
    _, cut_edge, _, p1, p2 = tilted_edges[0]

    # B = anchor (high_side), C = extremo movido
    if high_side == "min":
        if p1.y < p2.y:
            B_pt, C_pt = p1, p2
        else:
            B_pt, C_pt = p2, p1
        a_y_dir = +1
    else:
        if p1.y > p2.y:
            B_pt, C_pt = p1, p2
        else:
            B_pt, C_pt = p2, p1
        a_y_dir = -1

    B_idx = _vertex_index_for_point(view, B_pt)
    C_idx = _vertex_index_for_point(view, C_pt)
    if B_idx is None or C_idx is None:
        return []

    # Cosmetic vertex A en posicion "corte cuadrado hipotetico".
    # En DrawProjGroupItem, makeCosmeticVertex usa WORLD pre-scale con Y-DOWN.
    edge_len_paper = cut_edge.Length
    A_paper_y = B_pt.y + a_y_dir * edge_len_paper
    inv_scale = 1.0 / float(ortho_scale)
    A_input = FreeCAD.Vector(B_pt.x * inv_scale, -A_paper_y * inv_scale, 0)
    visible_count_before = len(view.getVisibleVertexes())
    try:
        view.makeCosmeticVertex(A_input)
    except Exception as e:
        log("  angle_cut " + face + ": cosmetic vertex fallo: " + str(e))
        return []
    doc.recompute()
    _process_events()
    A_idx = visible_count_before

    try:
        dim = doc.addObject("TechDraw::DrawViewDimension",
                            "DimAng_" + str(piece.get("piece_id", "")) + "_" + face)
        dim.Type = "Angle3Pt"
        dim.References2D = [
            (view, "Vertex" + str(A_idx)),
            (view, "Vertex" + str(B_idx)),
            (view, "Vertex" + str(C_idx)),
        ]
        outward_mag = max(edge_len_paper * 0.7, 5.0)
        outward_x = (+outward_mag) if face == "right" else (-outward_mag)
        y_offset = max(edge_len_paper * 0.4, 3.0)
        dim.X = B_pt.x + outward_x
        dim.Y = B_pt.y + y_offset
        dim.FormatSpec = "%.0w"
        page.addView(dim)
        doc.recompute()
        _process_events()
        log("  angle_cut " + face + " " + str(int(angle_deg)) + " deg (" + high_side + ")")
        return [dim]
    except Exception as e:
        log("  angle_cut " + face + ": dim fallo: " + str(e))
        return []


def add_feature_annotations(doc, page, proj, piece, ortho_scale):
    added = []
    for feature in piece.get("features", []) or []:
        ftype = feature.get("type")
        try:
            if ftype == "hole":
                added.extend(annotate_hole(doc, page, proj, piece, feature, ortho_scale))
            elif ftype == "angle_cut":
                added.extend(annotate_angle_cut(doc, page, proj, piece, feature, ortho_scale))
        except Exception as e:
            log("  feature " + str(ftype) + " fallo: " + str(e))
    if added:
        doc.recompute()
        _process_events()
    return added


def fill_title_block(page, piece, furniture_name, sheet_num, total_sheets, ortho_scale):
    template = page.Template
    if template is None:
        return
    current = dict(template.EditableTexts) if template.EditableTexts else {}
    from datetime import date as _date
    title = piece.get("name") or piece.get("piece_id", "")
    desired = {
        "title":              title,
        "creator":            "OpenWood",
        "approval_person":    "",
        "document_type":      furniture_name or "Plano de pieza",
        "drawing_number":     piece.get("piece_id", ""),
        "revision_index":     "01",
        "date_of_issue":      _date.today().isoformat(),
        "sheet_number":       str(sheet_num) + " / " + str(total_sheets),
        "language_code":      str(piece.get("quantity", 1)),
        "scale":              _fmt_scale(ortho_scale),
        "part_material":      piece.get("material") or "Madera",
        "general_tolerances": "ISO 2768-m",
        "legal_owner_1":      "OpenWood",
        "legal_owner_2":      furniture_name or "",
        "legal_owner_3":      "",
        "legal_owner_4":      "",
    }
    new_texts = dict(current)
    set_keys = []
    for key, value in desired.items():
        if key in current:
            new_texts[key] = str(value)
            set_keys.append(key)
    template.EditableTexts = new_texts
    template.touch()
    page.touch()
    log("  cajetin: " + str(len(set_keys)) + " campos rellenados")


def write_progress(output_dir, **kwargs):
    """Escribe el estado actual a <output_dir>/_progress.json. El backend lo
    lee en cada GET /planos/progress. Bypass del stdout buffering de FreeCAD
    GUI (que descarga todo al cerrar y mata la UX de progreso en tiempo real)."""
    try:
        path = os.path.join(output_dir, "_progress.json")
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(kwargs, f)
            f.flush()
            try:
                os.fsync(f.fileno())
            except Exception:
                pass
        os.replace(tmp, path)
    except Exception:
        pass


def _progress(output_dir, piece_id, step):
    """Escribe a disco el ultimo paso completado. Si FreeCAD crashea nativamente
    (heap corruption) este fichero indica donde se quedo."""
    try:
        path = os.path.join(output_dir, "_progress.flag")
        with open(path, "w", encoding="utf-8") as f:
            f.write(piece_id + " :: " + step + "\n")
            f.flush()
            try:
                os.fsync(f.fileno())
            except Exception:
                pass
    except Exception:
        pass


def generate_piece_page(furniture_name, piece, idx, total, output_dir, template):
    piece_id = piece["piece_id"]
    name = piece.get("name", piece_id)
    log("[" + str(idx) + "/" + str(total) + "] " + name)
    _progress(output_dir, piece_id, "start")
    write_progress(output_dir, phase="piece", current=idx, total=total, name=name)

    doc = FreeCAD.newDocument(piece_id)
    try:
        _progress(output_dir, piece_id, "build_shape")
        shape = build_shape(piece)
        part_obj = doc.addObject("Part::Feature", piece_id.replace("-", "_"))
        part_obj.Shape = shape
        part_obj.Label = name
        doc.recompute()

        bbox = part_obj.Shape.BoundBox
        ortho_scale = pick_ortho_scale(bbox)
        iso_scale   = pick_iso_scale(bbox)
        log("  escala 1:" + str(round(1 / ortho_scale)) + " (iso 1:" + str(round(1 / iso_scale)) + ")")

        _progress(output_dir, piece_id, "create_page")
        page = doc.addObject("TechDraw::DrawPage", "Page")
        template_obj = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
        if template:
            template_obj.Template = template
        page.Template = template_obj

        # ── Grupo ortografico (primer angulo) via DrawProjGroup ──
        # proj.X/Y es el CENTRO del alzado (ancla). En primer angulo el grupo
        # se extiende hacia abajo (planta) y a la izquierda (perfil derecho),
        # asi que centramos el GRUPO calculando los limites del ancla.
        L, W, H = bbox.XLength, bbox.YLength, bbox.ZLength
        x_min_anchor = ORTHO_X_MIN + SAFETY + L / 2 * ortho_scale + GROUP_GAP + W * ortho_scale
        x_max_anchor = ORTHO_X_MAX - SAFETY - L / 2 * ortho_scale
        proj_x = (x_min_anchor + x_max_anchor) / 2
        y_min_anchor = ORTHO_Y_MIN + SAFETY + H / 2 * ortho_scale + GROUP_GAP + W * ortho_scale
        y_max_anchor = ORTHO_Y_MAX - SAFETY - H / 2 * ortho_scale
        proj_y = (y_min_anchor + y_max_anchor) / 2

        _progress(output_dir, piece_id, "add_views")
        proj = doc.addObject("TechDraw::DrawProjGroup", "ProjGroup")
        page.addView(proj)
        proj.Source    = [part_obj]
        proj.ScaleType = "Custom"
        proj.Scale     = ortho_scale
        proj.addProjection("Front")
        doc.recompute()
        proj.addProjection("Top")
        if piece.get("shape") != "cylinder":
            proj.addProjection("Right")
        proj.X = proj_x
        proj.Y = proj_y
        doc.recompute()

        # ── Isometrica como DrawViewPart aparte (escala independiente) ──
        # Direction=(1,-1,1) + XDirection=(1,1,0): camara en +X,-Y,+Z, ve las
        # caras +X,-Y (mismas que el alzado) y +Z. Sin XDirection explicito
        # TechDraw rota la proyeccion aleatoriamente.
        iso = doc.addObject("TechDraw::DrawViewPart", "ViewIso")
        page.addView(iso)
        iso.Source     = [part_obj]
        iso.Direction  = FreeCAD.Vector(1, -1, 1)
        iso.XDirection = FreeCAD.Vector(1, 1, 0)
        iso.ScaleType  = "Custom"
        iso.Scale      = iso_scale
        iso.X = (ISO_X_MIN + ISO_X_MAX) / 2
        iso.Y = (ISO_Y_MIN + ISO_Y_MAX) / 2

        _progress(output_dir, piece_id, "recompute")
        doc.recompute()
        _progress(output_dir, piece_id, "wait_hlr")
        _wait_for_visible_edges(iso, timeout_s=30.0)

        # Cotas generales (extension total de las vistas)
        _progress(output_dir, piece_id, "add_dimensions")
        try:
            add_dimensions(doc, page, proj, piece)
        except Exception as e:
            log("  WARN cotas: " + str(e))

        # Anotaciones de features (cruz + diametro en holes, ang3pt en angle_cut)
        _progress(output_dir, piece_id, "add_feature_annotations")
        try:
            add_feature_annotations(doc, page, proj, piece, ortho_scale)
        except Exception as e:
            log("  WARN feature annotations: " + str(e))

        # Cajetin
        _progress(output_dir, piece_id, "fill_title_block")
        try:
            fill_title_block(page, piece, furniture_name, idx, total, ortho_scale)
        except Exception as e:
            log("  WARN cajetin: " + str(e))

        # Drenar Qt events antes de exportar (HLR async + lifecycle)
        _progress(output_dir, piece_id, "drain_events_pre_export")
        app = QApplication.instance()
        for _ in range(50):
            if app:
                app.processEvents()
            QtCore.QThread.msleep(60)

        # CRITICO: activar la pagina (equivalente a doble-clic en el arbol).
        # Sin esto TechDraw exporta el marco/cajetin y las vistas DESPLAZADOS.
        _progress(output_dir, piece_id, "activate_page")
        try:
            gui_doc = FreeCADGui.getDocument(page.Document.Name)
            vp = gui_doc.getObject(page.Name)
            if hasattr(vp, "doubleClicked"):
                vp.doubleClicked()
        except Exception as e:
            log("  WARN activate_page: " + str(e))
        for _ in range(12):
            if app:
                app.processEvents()
            QtCore.QThread.msleep(50)

        pdf_path = os.path.join(output_dir, piece_id + ".pdf")
        _progress(output_dir, piece_id, "export_pdf_call")
        try:
            TechDrawGui.export([page], pdf_path)
        except (AttributeError, TypeError):
            TechDrawGui.exportPageAsPdf(page, pdf_path)
        _progress(output_dir, piece_id, "export_pdf_done")

        for _ in range(20):
            if app:
                app.processEvents()
            QtCore.QThread.msleep(50)

        _progress(output_dir, piece_id, "complete")
        log("  -> " + pdf_path)
        return pdf_path
    finally:
        # No cerramos el documento: TechDraw puede tener tareas async pendientes
        # que provoquen use-after-free. FreeCAD limpia al salir del proceso.
        pass


def merge_pdfs(pdf_paths, output_path):
    if not pdf_paths:
        return False
    if len(pdf_paths) == 1:
        with open(pdf_paths[0], "rb") as src, open(output_path, "wb") as dst:
            dst.write(src.read())
        return True
    try:
        from pypdf import PdfWriter
        writer = PdfWriter()
        for p in pdf_paths:
            writer.append(p)
        with open(output_path, "wb") as f:
            writer.write(f)
        writer.close()
        return True
    except ImportError:
        log("WARN pypdf no instalado, sirviendo solo el primer PDF")
        with open(pdf_paths[0], "rb") as src, open(output_path, "wb") as dst:
            dst.write(src.read())
        return True


def run():
    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path or not os.path.isfile(json_path):
        raise RuntimeError("OPENWOOD_JSON invalido: " + repr(json_path))
    output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "").strip()
    if not output_root:
        raise RuntimeError("OPENWOOD_OUTPUT_DIR no definido")
    pdf_path = os.environ.get("OPENWOOD_PDF_PATH", "").strip()
    if not pdf_path:
        raise RuntimeError("OPENWOOD_PDF_PATH no definido")

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    data["pieces"] = [normalize_piece(p) for p in data.get("pieces", [])]
    furniture_id = data["furniture_id"]
    furniture_name = data.get("furniture_name", furniture_id)
    pieces = [p for p in data.get("pieces", []) if p.get("shape") in ("box", "cylinder")]
    if not pieces:
        raise RuntimeError("Sin piezas estructurales para planos")

    output_dir = os.path.join(output_root, furniture_id)
    os.makedirs(output_dir, exist_ok=True)
    write_progress(output_dir, phase="starting")
    log("Mueble: " + furniture_name)
    log("Piezas: " + str(len(pieces)))

    template = find_template()
    if template:
        log("Template: " + template)
    else:
        log("WARN: sin template A4 horizontal")

    pdfs = []
    for idx, piece in enumerate(pieces, start=1):
        try:
            p = generate_piece_page(furniture_name, piece, idx, len(pieces), output_dir, template)
            pdfs.append(p)
        except Exception as e:
            log("  ERROR " + str(piece.get("piece_id")) + ": " + str(e))
            traceback.print_exc()

    if not pdfs:
        raise RuntimeError("Ningun PDF generado")

    merge_pdfs(pdfs, pdf_path)
    log("Combinado: " + pdf_path)
    write_progress(output_dir, phase="done")
    with open(os.path.join(output_dir, "_done.flag"), "w", encoding="utf-8") as f:
        f.write("ok\n")


def main():
    try:
        run()
        log("OK")
    except Exception:
        log("ERROR")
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
    finally:
        # os._exit termina el proceso sin pasar por el handler de cierre de
        # FreeCAD, que mostraria un dialogo "save changes?" por cada documento
        # modificado y bloquearia al backend. Los PDFs ya estan en disco; las
        # modificaciones pendientes son solo en memoria y se descartan.
        try:
            QtCore.QTimer.singleShot(500, lambda: os._exit(0))
        except Exception:
            os._exit(0)


QtCore.QTimer.singleShot(1500, main)
`;

export type DrawingsJob = {
  furnitureId: string;
  payload: Record<string, unknown>;
};

export type DrawingsProgress =
  | { phase: "starting" }
  | { phase: "piece"; current: number; total: number; name: string }
  | { phase: "done" }
  | { phase: "error"; message: string };

export async function generateDrawings(
  job: DrawingsJob,
): Promise<{ pdfPath: string }> {
  const jobsDir = join(FREECAD_OUTPUT_DIR, "_jobs");
  mkdirSync(jobsDir, { recursive: true });

  const stamp = Date.now();
  const jsonPath = join(jobsDir, `drawings-${stamp}.json`);
  const scriptPath = join(jobsDir, `drawings-${stamp}.py`);
  const pdfPath = join(
    FREECAD_OUTPUT_DIR,
    job.furnitureId,
    `${job.furnitureId}.pdf`,
  );
  mkdirSync(join(FREECAD_OUTPUT_DIR, job.furnitureId), { recursive: true });

  writeFileSync(jsonPath, JSON.stringify(job.payload, null, 2), "utf-8");
  writeFileSync(scriptPath, PY_GENERATE_DRAWINGS, "utf-8");

  await runFreeCAD(scriptPath, {
    OPENWOOD_JSON: jsonPath,
    OPENWOOD_OUTPUT_DIR: FREECAD_OUTPUT_DIR,
    OPENWOOD_PDF_PATH: pdfPath,
    OPENWOOD_TEMPLATE: FREECAD_TEMPLATE_PATH,
    OPENWOOD_LIB_DIR: FREECAD_LIB_DIR,
  });

  // Validar que FreeCAD haya generado el marker de exito
  const doneFlag = join(FREECAD_OUTPUT_DIR, job.furnitureId, "_done.flag");
  const errorFlag = join(FREECAD_OUTPUT_DIR, job.furnitureId, "_error.flag");
  try {
    const errTxt = readFileSync(errorFlag, "utf-8");
    throw new Error(`FreeCAD reporto error: ${errTxt.split("\n").slice(-3).join(" ")}`);
  } catch (e) {
    if (e instanceof Error && /reporto error/.test(e.message)) throw e;
    // _error.flag no existe -> seguir
  }
  try {
    readFileSync(doneFlag, "utf-8");
  } catch {
    throw new Error("FreeCAD termino sin generar marker de exito");
  }

  return { pdfPath };
}

function runFreeCAD(scriptPath: string, env: Record<string, string>): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(FREECAD_EXE, [scriptPath], {
      env: { ...process.env, ...env },
    });

    let lastError = "";
    proc.stdout.on("data", (d: Buffer) => {
      const txt = d.toString("utf-8");
      if (process.env.OPENWOOD_VERBOSE) process.stdout.write(txt);
    });
    proc.stderr.on("data", (d: Buffer) => {
      const txt = d.toString("utf-8");
      lastError = txt;
      if (process.env.OPENWOOD_VERBOSE) process.stderr.write(txt);
    });

    const killTimer = setTimeout(() => {
      try { proc.kill("SIGKILL"); } catch { /* noop */ }
      rejectPromise(new Error(`FreeCAD excedio ${FREECAD_TIMEOUT_MS / 1000}s`));
    }, FREECAD_TIMEOUT_MS);

    proc.on("error", (err) => {
      clearTimeout(killTimer);
      rejectPromise(
        new Error(
          `No se pudo lanzar FreeCAD en ${FREECAD_EXE}: ${err.message}. ` +
            `Define FREECAD_EXE en .env si esta en otra ruta.`,
        ),
      );
    });

    proc.on("close", (code) => {
      clearTimeout(killTimer);
      if (code === 0 || code === null) resolvePromise();
      else rejectPromise(new Error(`FreeCAD termino con codigo ${code}: ${lastError.slice(-200)}`));
    });
  });
}
