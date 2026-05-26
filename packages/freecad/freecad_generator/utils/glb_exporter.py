"""Exporta cada pieza generada a un único archivo .glb (glTF binario)
con UNA sola malla.

Pipeline (4 pasos):
  1. `Import.export([part_feature], path.gltf)` — exporter nativo de
     FreeCAD, el mismo que la GUI "File → Export → glTF". Produce
     `.gltf` + `.bin` con positions, normales, tangentes, etc., pero
     con una primitive por cada CARA del BRep (Seat Board con 7 caras
     → 7 primitives).
  2. Cargamos el `.gltf` con `pygltflib` y leemos los arrays de cada
     accessor (POSITION, NORMAL, TANGENT, TEXCOORD_0, INDICES) usando
     numpy directamente sobre el binary blob.
  3. Concatenamos todos los arrays en uno solo y reindexamos: cada
     bloque de indices se desplaza por el vertex_offset acumulado.
  4. Reconstruimos un glTF nuevo con un solo buffer + un solo mesh + una
     sola primitive y lo serializamos como `.glb` con
     `gltf.save_binary(path)`. Cleanup de los intermedios.

Por qué este pipeline y no otros (descubierto iterando el 2026-05-22):
  - `Import.export(.glb)` directo: una primitive por cara del BRep
    (mismo problema que el `.gltf`, además sin facilidad de
    post-procesado).
  - Construcción manual del glTF desde la topología cruda
    (`MeshPart.meshFromShape` + numpy): produce un solo mesh, pero solo
    con POSITION + indices (sin normales) → Babylon hace flat-shading y
    el shader procedural de madera no ilumina bien.
  - `Mesh.export(.glb)` o `.gltf`: lanza "Cannot determine the mesh
    format from the file name" en FreeCAD 1.1.
  - **Híbrido (esta versión)**: dejamos a FreeCAD generar el `.gltf`
    completo (con todos los attributes que el shader necesita), y
    post-procesamos a single-mesh con pygltflib + numpy.

SIN material/texture metadata — solo geometría. El campo `material` del
JSON ya tiene esa info; el frontend (Babylon + shader procedural de
madera) decide la variante.
"""
import glob
import os
import warnings

import Import
import numpy as np


# Tamaño mínimo razonable de un .glb con geometría real.
_MIN_GLB_SIZE = 200

# glTF componentType → numpy dtype
_DTYPE_MAP = {
    5120: np.int8,    # BYTE
    5121: np.uint8,   # UNSIGNED_BYTE
    5122: np.int16,   # SHORT
    5123: np.uint16,  # UNSIGNED_SHORT
    5125: np.uint32,  # UNSIGNED_INT
    5126: np.float32, # FLOAT
}

# glTF accessor type → componentes por elemento
_COMP_COUNT = {
    "SCALAR": 1,
    "VEC2":   2,
    "VEC3":   3,
    "VEC4":   4,
}


def _cleanup_intermediates(gltf_path):
    """Borra el .gltf y cualquier .bin/.bin* asociado al mismo base name."""
    base_dir = os.path.dirname(gltf_path) or "."
    base_name = os.path.splitext(os.path.basename(gltf_path))[0]
    patterns = [
        os.path.join(base_dir, f"{base_name}.gltf"),
        os.path.join(base_dir, f"{base_name}.bin*"),
    ]
    for pattern in patterns:
        for p in glob.glob(pattern):
            try:
                os.remove(p)
            except OSError:
                pass


def _read_accessor(gltf, blob, accessor_idx):
    """Lee un accessor del binary blob y devuelve un numpy array.

    Soporta SCALAR / VEC2 / VEC3 / VEC4 con cualquier componentType
    estándar. Para multi-componente devuelve shape (count, n_comp).
    """
    acc = gltf.accessors[accessor_idx]
    bv = gltf.bufferViews[acc.bufferView]

    dtype = _DTYPE_MAP[acc.componentType]
    n_comp = _COMP_COUNT[acc.type]

    offset = (bv.byteOffset or 0) + (acc.byteOffset or 0)
    n_bytes = acc.count * n_comp * np.dtype(dtype).itemsize
    raw = blob[offset:offset + n_bytes]

    arr = np.frombuffer(raw, dtype=dtype)
    if n_comp > 1:
        arr = arr.reshape(acc.count, n_comp)
    return arr.copy()   # detach de la memoria del blob original


def _merge_primitives(src, blob):
    """Itera todas las primitives de todos los meshes de `src` y devuelve
    arrays unificados `(positions, normals, tangents, uvs, indices)`.
    Las entradas que no existan en el source devuelven None.
    """
    all_prims = []
    for mesh in src.meshes:
        all_prims.extend(mesh.primitives)
    if not all_prims:
        raise RuntimeError("Source glTF no tiene primitives")

    # Asumimos que todas las primitives comparten el mismo set de attrs
    # (cierto cuando vienen del mismo BRep tessellated por FreeCAD).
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
            idx = _read_accessor(src, blob, prim.indices).astype(np.uint32)
        else:
            # Sin indices: 0..N-1 referenciando los vertices de esta primitive
            idx = np.arange(len(pos), dtype=np.uint32)
        indices.append(idx + vertex_offset)

        vertex_offset += len(pos)

    return (
        np.concatenate(positions, axis=0).astype(np.float32),
        np.concatenate(normals,   axis=0).astype(np.float32) if has_normal  else None,
        np.concatenate(tangents,  axis=0).astype(np.float32) if has_tangent else None,
        np.concatenate(uvs,       axis=0).astype(np.float32) if has_uv      else None,
        np.concatenate(indices,   axis=0).astype(np.uint32),
    )


def _build_single_mesh_gltf(name, positions, normals, tangents, uvs, indices):
    """Construye un GLTF2 con UNA mesh + UNA primitive que contiene los
    arrays unificados pasados por parámetro."""
    from pygltflib import (
        GLTF2, Asset, Scene, Node, Mesh as GltfMesh, Primitive, Attributes,
        Buffer, BufferView, Accessor,
        ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER,
        FLOAT, UNSIGNED_INT,
    )

    binary_parts = []
    buffer_views = []
    accessors    = []

    def _add_attr(arr, target, dtype):
        """Añade un array al buffer (padded a 4 B) y crea su BufferView.
        Devuelve el índice del BufferView recién creado."""
        offset = sum(len(p) for p in binary_parts)
        data = arr.astype(dtype).tobytes()
        byte_len = len(data)                       # tamaño REAL (sin padding)
        pad = (4 - byte_len % 4) % 4
        binary_parts.append(data + b"\x00" * pad)
        bv_idx = len(buffer_views)
        buffer_views.append(BufferView(
            buffer=0,
            byteOffset=offset,
            byteLength=byte_len,
            target=target,
        ))
        return bv_idx

    # POSITION (obligatorio + min/max)
    pos_bv = _add_attr(positions, ARRAY_BUFFER, np.float32)
    accessors.append(Accessor(
        bufferView=pos_bv,
        componentType=FLOAT,
        count=len(positions),
        type="VEC3",
        min=positions.min(axis=0).tolist(),
        max=positions.max(axis=0).tolist(),
    ))
    pos_acc = len(accessors) - 1

    norm_acc = None
    if normals is not None:
        norm_bv = _add_attr(normals, ARRAY_BUFFER, np.float32)
        accessors.append(Accessor(
            bufferView=norm_bv,
            componentType=FLOAT,
            count=len(normals),
            type="VEC3",
        ))
        norm_acc = len(accessors) - 1

    tan_acc = None
    if tangents is not None:
        tan_bv = _add_attr(tangents, ARRAY_BUFFER, np.float32)
        accessors.append(Accessor(
            bufferView=tan_bv,
            componentType=FLOAT,
            count=len(tangents),
            type="VEC4",
        ))
        tan_acc = len(accessors) - 1

    uv_acc = None
    if uvs is not None:
        uv_bv = _add_attr(uvs, ARRAY_BUFFER, np.float32)
        accessors.append(Accessor(
            bufferView=uv_bv,
            componentType=FLOAT,
            count=len(uvs),
            type="VEC2",
        ))
        uv_acc = len(accessors) - 1

    # INDICES
    idx_bv = _add_attr(indices, ELEMENT_ARRAY_BUFFER, np.uint32)
    accessors.append(Accessor(
        bufferView=idx_bv,
        componentType=UNSIGNED_INT,
        count=len(indices),
        type="SCALAR",
    ))
    idx_acc = len(accessors) - 1

    attrs = Attributes(POSITION=pos_acc)
    if norm_acc is not None:
        attrs.NORMAL     = norm_acc
    if tan_acc is not None:
        attrs.TANGENT    = tan_acc
    if uv_acc is not None:
        attrs.TEXCOORD_0 = uv_acc

    binary_blob = b"".join(binary_parts)

    gltf = GLTF2()
    gltf.asset       = Asset(version="2.0", generator="OpenWood")
    gltf.buffers     = [Buffer(byteLength=len(binary_blob))]
    gltf.bufferViews = buffer_views
    gltf.accessors   = accessors
    gltf.meshes = [GltfMesh(
        name=name,
        primitives=[Primitive(attributes=attrs, indices=idx_acc)],
    )]
    gltf.nodes  = [Node(name=name, mesh=0)]
    gltf.scenes = [Scene(nodes=[0])]
    gltf.scene  = 0

    gltf.set_binary_blob(binary_blob)
    return gltf


def export_piece_glb(obj, glb_path):
    """Exporta `obj` (Part::Feature) a un .glb de UNA sola malla en
    `glb_path`. Devuelve la ruta. Lanza RuntimeError si algo falla.
    """
    try:
        from pygltflib import GLTF2, BufferFormat
    except ImportError:
        raise RuntimeError(
            "`pygltflib` no está instalado. Instálalo con:\n"
            "  pip install pygltflib --target "
            "C:\\Users\\Oscar\\Desktop\\OpenWood\\lib"
        )

    out_dir = os.path.dirname(glb_path)
    if out_dir and not os.path.exists(out_dir):
        os.makedirs(out_dir, exist_ok=True)
    if os.path.exists(glb_path):
        os.remove(glb_path)

    base, _ = os.path.splitext(glb_path)
    gltf_path = base + ".gltf"
    _cleanup_intermediates(gltf_path)

    # 1. Exporter nativo de FreeCAD → .gltf + .bin (multi-primitive)
    Import.export([obj], gltf_path)
    if not os.path.exists(gltf_path):
        raise RuntimeError(f"FreeCAD no generó el .gltf: {gltf_path}")

    # 2. Cargar el .gltf y consolidar el .bin externo en el blob interno.
    #    `load()` solo parsea el JSON; el .bin queda referenciado vía
    #    `buffer.uri` pero NO se lee. `convert_buffers(BINARYBLOB)` fuerza
    #    a pygltflib a leer el .bin y meter los bytes en `binary_blob()`.
    try:
        src = GLTF2().load(gltf_path)
        # Silencia el UserWarning "Conversion will leave X.bin file
        # orphaned…" — es benigno porque borramos el .bin justo después
        # con `_cleanup_intermediates`.
        with warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message=r".*orphaned since data is now in the GLTF object.*",
                category=UserWarning,
            )
            src.convert_buffers(BufferFormat.BINARYBLOB)
        blob = src.binary_blob()
        if blob is None:
            raise RuntimeError(
                f"pygltflib no pudo consolidar el binary blob: {gltf_path}"
            )

        # 3. Fusionar primitives y reconstruir como single-mesh
        pos, norm, tan, uv, indices = _merge_primitives(src, blob)
        merged = _build_single_mesh_gltf(
            obj.Label, pos, norm, tan, uv, indices,
        )

        # 4. Serializar como .glb monolítico
        merged.save_binary(glb_path)
    finally:
        # Cleanup de los intermedios incluso si fallamos a medias
        _cleanup_intermediates(gltf_path)

    if not os.path.exists(glb_path):
        raise RuntimeError(f"No se generó el .glb: {glb_path}")
    size = os.path.getsize(glb_path)
    if size < _MIN_GLB_SIZE:
        raise RuntimeError(
            f".glb sospechosamente pequeño ({size} B): {glb_path}"
        )

    n_prims_in = sum(len(m.primitives) for m in src.meshes)
    print(f"  GLB: {os.path.basename(glb_path)} "
          f"(fusionadas {n_prims_in} → 1 primitives, "
          f"{len(pos)} verts, {len(indices) // 3} tris)")
    return glb_path
