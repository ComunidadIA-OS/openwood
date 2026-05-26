import json


VALID_SHAPES = {"box", "cylinder"}
VALID_FEATURE_TYPES = {"fillet", "chamfer", "hole", "angle_cut"}
VALID_EDGE_GROUPS = {"all", "long_edges", "short_edges", "top_edges", "bottom_edges"}
VALID_FACES = {"top", "bottom", "front", "back", "left", "right"}
VALID_HOLE_SUBTYPES = {"through", "blind"}
VALID_AXES = {"length", "width", "height"}
VALID_SIDES = {"min", "max"}
VALID_VIEWS = {"front", "top", "side", "isometric"}
VALID_PAPERS = {"A4", "A3", "A2", "A1"}
# (v13: el enum hardware.type se eliminó. Hardware ahora es libre — cualquier
# pieza visible no fabricada por el carpintero, descrita por `name`.)

# Ejes que están en el plano de cada cara (los que puede usar angle_cut)
FACE_PLANE_AXES = {
    "top":    {"length", "width"},
    "bottom": {"length", "width"},
    "front":  {"length", "height"},
    "back":   {"length", "height"},
    "left":   {"width", "height"},
    "right":  {"width", "height"},
}


class ValidationError(Exception):
    pass


def _require(obj, key, context):
    if key not in obj:
        raise ValidationError(f"{context}: falta campo obligatorio '{key}'")
    return obj[key]


def _validate_fillet(f, ctx):
    edges = _require(f, "edges", ctx)
    if edges not in VALID_EDGE_GROUPS:
        raise ValidationError(f"{ctx}: 'edges' debe ser uno de {VALID_EDGE_GROUPS}, got '{edges}'")
    radius = _require(f, "radius", ctx)
    if not isinstance(radius, (int, float)) or radius <= 0:
        raise ValidationError(f"{ctx}: 'radius' debe ser un número positivo")


def _validate_chamfer(f, ctx):
    edges = _require(f, "edges", ctx)
    if edges not in VALID_EDGE_GROUPS:
        raise ValidationError(f"{ctx}: 'edges' debe ser uno de {VALID_EDGE_GROUPS}, got '{edges}'")
    size = _require(f, "size", ctx)
    if not isinstance(size, (int, float)) or size <= 0:
        raise ValidationError(f"{ctx}: 'size' debe ser un número positivo")


def _validate_hole(f, ctx):
    subtype = _require(f, "subtype", ctx)
    if subtype not in VALID_HOLE_SUBTYPES:
        raise ValidationError(f"{ctx}: 'subtype' debe ser uno de {VALID_HOLE_SUBTYPES}")
    face = _require(f, "face", ctx)
    if face not in VALID_FACES:
        raise ValidationError(f"{ctx}: 'face' debe ser uno de {VALID_FACES}")
    diameter = _require(f, "diameter", ctx)
    if not isinstance(diameter, (int, float)) or diameter <= 0:
        raise ValidationError(f"{ctx}: 'diameter' debe ser un número positivo")
    depth = _require(f, "depth", ctx)
    if not isinstance(depth, (int, float)) or depth <= 0:
        raise ValidationError(f"{ctx}: 'depth' debe ser un número positivo")
    positions = _require(f, "positions", ctx)
    if not isinstance(positions, list) or len(positions) == 0:
        raise ValidationError(f"{ctx}: 'positions' debe ser una lista no vacía")
    for i, pos in enumerate(positions):
        if "x" not in pos or "z" not in pos:
            raise ValidationError(f"{ctx}: positions[{i}] debe tener 'x' y 'z'")


def _validate_angle_cut(f, ctx):
    face = _require(f, "face", ctx)
    if face not in VALID_FACES:
        raise ValidationError(f"{ctx}: 'face' debe ser uno de {VALID_FACES}")

    tilts = _require(f, "tilts", ctx)
    if not isinstance(tilts, list) or not (1 <= len(tilts) <= 2):
        raise ValidationError(f"{ctx}: 'tilts' debe ser una lista de 1 o 2 elementos")

    axes_seen = set()
    for j, tilt in enumerate(tilts):
        tctx = f"{ctx}, tilts[{j}]"
        axis = _require(tilt, "axis", tctx)
        if axis not in VALID_AXES:
            raise ValidationError(f"{tctx}: 'axis' debe ser uno de {VALID_AXES}")
        if axis not in FACE_PLANE_AXES[face]:
            raise ValidationError(
                f"{tctx}: 'axis' ({axis}) no está en el plano de la cara '{face}' "
                f"— debe ser uno de {FACE_PLANE_AXES[face]}"
            )
        if axis in axes_seen:
            raise ValidationError(f"{tctx}: 'axis' ({axis}) repetido — cada tilt usa un eje distinto")
        axes_seen.add(axis)

        angle = _require(tilt, "angle", tctx)
        if not isinstance(angle, (int, float)) or angle <= 0 or angle >= 90:
            raise ValidationError(f"{tctx}: 'angle' debe ser un número entre 0 y 90")

        high_side = _require(tilt, "high_side", tctx)
        if high_side not in VALID_SIDES:
            raise ValidationError(f"{tctx}: 'high_side' debe ser uno de {VALID_SIDES}")


def _validate_feature(f, piece_id, i):
    ctx = f"pieza '{piece_id}', feature[{i}]"
    ftype = _require(f, "type", ctx)
    if ftype not in VALID_FEATURE_TYPES:
        raise ValidationError(f"{ctx}: 'type' debe ser uno de {VALID_FEATURE_TYPES}, got '{ftype}'")
    if ftype == "fillet":
        _validate_fillet(f, ctx)
    elif ftype == "chamfer":
        _validate_chamfer(f, ctx)
    elif ftype == "hole":
        _validate_hole(f, ctx)
    elif ftype == "angle_cut":
        _validate_angle_cut(f, ctx)


def _validate_dimensions(dims, shape, piece_id):
    ctx = f"pieza '{piece_id}', dimensions"
    if shape == "box":
        for field in ("length", "width", "height"):
            val = _require(dims, field, ctx)
            if not isinstance(val, (int, float)) or val <= 0:
                raise ValidationError(f"{ctx}: '{field}' debe ser un número positivo")
    elif shape == "cylinder":
        for field in ("radius", "height"):
            val = _require(dims, field, ctx)
            if not isinstance(val, (int, float)) or val <= 0:
                raise ValidationError(f"{ctx}: '{field}' debe ser un número positivo")


def _validate_drawing(d, piece_id):
    ctx = f"pieza '{piece_id}', drawing"
    views = _require(d, "views", ctx)
    if not isinstance(views, list) or len(views) == 0:
        raise ValidationError(f"{ctx}: 'views' debe ser una lista no vacía")
    for v in views:
        if v not in VALID_VIEWS:
            raise ValidationError(f"{ctx}: vista '{v}' no válida, debe ser una de {VALID_VIEWS}")
    paper = _require(d, "paper", ctx)
    if paper not in VALID_PAPERS:
        raise ValidationError(f"{ctx}: 'paper' debe ser uno de {VALID_PAPERS}")


def _validate_piece(p):
    piece_id = _require(p, "piece_id", "pieza desconocida")
    _require(p, "name", f"pieza '{piece_id}'")

    shape = _require(p, "shape", f"pieza '{piece_id}'")
    if shape not in VALID_SHAPES:
        raise ValidationError(f"pieza '{piece_id}': 'shape' debe ser uno de {VALID_SHAPES}, got '{shape}'")

    dims = _require(p, "dimensions", f"pieza '{piece_id}'")
    _validate_dimensions(dims, shape, piece_id)

    # original_dimensions es opcional: lo añade la normalización si hubo rotación.
    # Si está, debe tener la misma estructura que dimensions.
    if "original_dimensions" in p:
        _validate_dimensions(p["original_dimensions"], shape,
                             f"{piece_id} (original_dimensions)")

    features = _require(p, "features", f"pieza '{piece_id}'")
    if not isinstance(features, list):
        raise ValidationError(f"pieza '{piece_id}': 'features' debe ser una lista")
    for i, f in enumerate(features):
        _validate_feature(f, piece_id, i)

    quantity = _require(p, "quantity", f"pieza '{piece_id}'")
    if not isinstance(quantity, int) or quantity <= 0:
        raise ValidationError(f"pieza '{piece_id}': 'quantity' debe ser un entero positivo")

    # 'drawing' es opcional: lo inyecta el pipeline, no Gemini. Se valida si está.
    if "drawing" in p:
        _validate_drawing(p["drawing"], piece_id)


def _validate_hardware_item(h, i):
    """Valida una entrada del array `hardware` (cualquier elemento NO
    fabricado por el carpintero: bisagras, pomos, tornillería, etc.).
    Solo se llama si el JSON tiene el campo `hardware` (es opcional).

    Desde v13 NO hay enum `type` — cualquier hardware visible se incluye
    sin categorizar."""
    ctx = f"hardware[{i}]"
    # piece_id y name son obligatorios desde v11 (coherencia con pieces:
    # frontend renderiza pieces + hardware en una sola tabla).
    piece_id = _require(h, "piece_id", ctx)
    if not isinstance(piece_id, str) or not piece_id:
        raise ValidationError(f"{ctx}: 'piece_id' debe ser string no vacío")
    name = _require(h, "name", ctx)
    if not isinstance(name, str) or not name:
        raise ValidationError(f"{ctx}: 'name' debe ser string no vacío")
    quantity = _require(h, "quantity", ctx)
    if not isinstance(quantity, int) or quantity <= 0:
        raise ValidationError(f"{ctx}: 'quantity' debe ser un entero positivo")
    # `description` es texto libre en castellano; opcional pero recomendado.
    if "description" in h and not isinstance(h["description"], str):
        raise ValidationError(f"{ctx}: 'description' debe ser string")


def validate(data):
    """Valida el dict JSON de entrada. Lanza ValidationError si hay algún problema."""
    _require(data, "furniture_id", "raíz")
    _require(data, "furniture_name", "raíz")
    _require(data, "unit", "raíz")

    pieces = _require(data, "pieces", "raíz")
    if not isinstance(pieces, list) or len(pieces) == 0:
        raise ValidationError("raíz: 'pieces' debe ser una lista no vacía")

    ids_seen = set()
    for p in pieces:
        _validate_piece(p)
        pid = p["piece_id"]
        if pid in ids_seen:
            raise ValidationError(f"piece_id duplicado: '{pid}'")
        ids_seen.add(pid)

    # `hardware` es opcional (lo añadió el prompt v10). Retrocompatible con
    # JSONs anteriores que no lo traen. Desde v11 cada entrada lleva
    # `piece_id` + `name` y el `piece_id` debe ser único contra `pieces`.
    if "hardware" in data:
        hardware = data["hardware"]
        if not isinstance(hardware, list):
            raise ValidationError("raíz: 'hardware' debe ser una lista (o no estar)")
        for i, h in enumerate(hardware):
            _validate_hardware_item(h, i)
            hpid = h["piece_id"]
            if hpid in ids_seen:
                raise ValidationError(
                    f"piece_id duplicado: '{hpid}' aparece en pieces y hardware"
                )
            ids_seen.add(hpid)

    return True


def load_json(path):
    """Carga un JSON de mueble tolerando envoltorios y diferentes encodings.

    - Encoding: detecta BOM (UTF-8, UTF-16 LE/BE). Sin BOM asume UTF-8.
      Esto importa porque PowerShell 5.1 escribe UTF-16 LE por defecto
      al redirigir con `>`, y a veces editores guardan con BOM.
    - Envoltorios: code fences (```json ... ```), texto antes/después.
      Extrae el objeto desde el primer '{' al último '}'.
    """
    # Detección de encoding por BOM
    with open(path, "rb") as f:
        raw = f.read()
    if raw.startswith(b"\xff\xfe"):
        text = raw.decode("utf-16-le")
    elif raw.startswith(b"\xfe\xff"):
        text = raw.decode("utf-16-be")
    elif raw.startswith(b"\xef\xbb\xbf"):
        text = raw.decode("utf-8-sig")
    else:
        text = raw.decode("utf-8")

    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        raise ValueError(f"No se encontró un objeto JSON en: {path}")
    return json.loads(text[start:end + 1])
