import math

import Part
from FreeCAD import Vector

# "length"/"width"/"height" -> eje de coordenadas del box (makeBox: X=length, Y=width, Z=height)
_AXIS_MAP = {"length": "x", "width": "y", "height": "z"}

# cara -> (eje normal, extremo "min"/"max")
_FACE_MAP = {
    "top":    ("z", "max"),
    "bottom": ("z", "min"),
    "front":  ("y", "min"),
    "back":   ("y", "max"),
    "left":   ("x", "min"),
    "right":  ("x", "max"),
}


def _classify_edges(shape):
    """Devuelve un dict con listas de aristas clasificadas por grupo."""
    bbox = shape.BoundBox
    max_dim = max(bbox.XLength, bbox.YLength, bbox.ZLength)
    min_dim = min(bbox.XLength, bbox.YLength, bbox.ZLength)
    long_threshold = (max_dim + min_dim) / 2

    groups = {"all": [], "long_edges": [], "short_edges": [], "top_edges": [], "bottom_edges": []}

    for i, edge in enumerate(shape.Edges):
        is_linear = isinstance(edge.Curve, (Part.Line, Part.LineSegment))
        z_min = edge.BoundBox.ZMin
        z_max = edge.BoundBox.ZMax

        # Todas las aristas van a "all" (lineales y curvas)
        groups["all"].append(i + 1)

        # long/short solo tiene sentido para aristas lineales
        if is_linear:
            length = edge.Length
            if length >= long_threshold:
                groups["long_edges"].append(i + 1)
            else:
                groups["short_edges"].append(i + 1)

        # top/bottom por posicion Z — aplica a lineales Y curvas (ej. arista circular del cilindro)
        if abs(z_max - bbox.ZMax) < 0.01:
            groups["top_edges"].append(i + 1)
        elif abs(z_min - bbox.ZMin) < 0.01:
            groups["bottom_edges"].append(i + 1)

    return groups


def _max_safe_radius(shape, edge_group, safety=0.9):
    """Radio máximo geométricamente seguro para un fillet/chamfer sobre
    el grupo de aristas dado, en función de las dimensiones del bbox.

    Razonamiento: para una arista A con dos caras adyacentes, el fillet
    de radio R "se come" R unidades de cada cara desde la arista. Cuando
    dos aristas perpendiculares adyacentes están AMBAS filetedas con
    radio R, se encuentran en el corner y se solapan si R > min(dim)/2
    de las dimensiones perpendiculares compartidas.

    Por grupo (asumiendo box LxWxH con dims ascending = [d0, d1, d2]):
      - `all`         → R ≤ d0/2  (todas las caras, dim más pequeña)
      - `long_edges`  → R ≤ d0/2  (caras perpendiculares al eje largo)
      - `short_edges` → R ≤ d0/2  (perímetro de las caras finales d0xd1)
      - `top_edges`,
        `bottom_edges`→ R ≤ min(L,W)/2 (cara top/bottom = XY)

    `safety` (default 0.9) deja margen para que FreeCAD no falle al
    borde del límite teórico.
    """
    bb = shape.BoundBox
    L, W, H = bb.XLength, bb.YLength, bb.ZLength
    dims = sorted([L, W, H])  # ascending

    if edge_group in ("all", "long_edges", "short_edges"):
        return dims[0] / 2 * safety
    elif edge_group in ("top_edges", "bottom_edges"):
        return min(L, W) / 2 * safety
    return float("inf")


def _cap_radius(shape, feature, kind):
    """Devuelve (radio_aplicado, mensaje) tras capear si excede el máximo
    seguro. `kind` es 'fillet' o 'chamfer' (para el log y la clave del
    radio: 'radius' o 'size'). Devuelve `(None, mensaje)` si el radio
    seguro es prácticamente 0 (skip).
    """
    key = "radius" if kind == "fillet" else "size"
    requested = feature[key]
    edge_group = feature["edges"]
    max_safe = _max_safe_radius(shape, edge_group)

    if max_safe < 0.5:
        bb = shape.BoundBox
        return None, (
            f"  {kind} WARNING: máximo seguro {max_safe:.2f} mm demasiado "
            f"pequeño para pieza {bb.XLength:.0f}×{bb.YLength:.0f}×"
            f"{bb.ZLength:.0f} grupo '{edge_group}' — se omite"
        )

    if requested > max_safe:
        bb = shape.BoundBox
        return max_safe, (
            f"  {kind} WARNING: radio {requested} excede el máximo seguro "
            f"{max_safe:.1f} mm para pieza {bb.XLength:.0f}×{bb.YLength:.0f}×"
            f"{bb.ZLength:.0f} grupo '{edge_group}' — capeado a "
            f"{max_safe:.1f}"
        )

    return requested, None


def apply_fillet(shape, feature):
    edge_group = feature["edges"]
    groups = _classify_edges(shape)
    edge_indices = groups.get(edge_group, [])

    if not edge_indices:
        print(f"  fillet: no se encontraron aristas para '{edge_group}', se omite")
        return shape

    radius, warn_msg = _cap_radius(shape, feature, "fillet")
    if warn_msg:
        print(warn_msg)
    if radius is None:
        return shape

    # Mutar el feature para reflejar el radio APLICADO (puede diferir del
    # solicitado si hubo cap). Así anotaciones futuras leerán el valor
    # correcto sin tener que re-medirlo desde la geometría.
    feature["radius"] = radius

    try:
        return shape.makeFillet(radius, [shape.Edges[i - 1] for i in edge_indices])
    except Exception as e:
        print(f"  fillet ERROR: {e} — se omite")
        return shape


def apply_chamfer(shape, feature):
    edge_group = feature["edges"]
    groups = _classify_edges(shape)
    edge_indices = groups.get(edge_group, [])

    if not edge_indices:
        print(f"  chamfer: no se encontraron aristas para '{edge_group}', se omite")
        return shape

    size, warn_msg = _cap_radius(shape, feature, "chamfer")
    if warn_msg:
        print(warn_msg)
    if size is None:
        return shape

    # Mutar el feature para reflejar el size APLICADO (ver apply_fillet).
    feature["size"] = size

    try:
        return shape.makeChamfer(size, [shape.Edges[i - 1] for i in edge_indices])
    except Exception as e:
        print(f"  chamfer ERROR: {e} — se omite")
        return shape


def apply_hole(shape, feature):
    bbox = shape.BoundBox
    subtype = feature["subtype"]
    face = feature["face"]
    diameter = feature["diameter"]
    depth = feature["depth"]
    radius = diameter / 2

    # Orientación del agujero según la cara
    face_config = {
        "bottom": (Vector(0, 0,  1), bbox.ZMin),
        "top":    (Vector(0, 0, -1), bbox.ZMax),
        "front":  (Vector(0,  1, 0), bbox.YMin),
        "back":   (Vector(0, -1, 0), bbox.YMax),
        "left":   (Vector( 1, 0, 0), bbox.XMin),
        "right":  (Vector(-1, 0, 0), bbox.XMax),
    }

    if face not in face_config:
        print(f"  hole: cara '{face}' no reconocida, se omite")
        return shape

    direction, face_z = face_config[face]
    hole_depth = depth if subtype == "blind" else max(bbox.XLength, bbox.YLength, bbox.ZLength)

    result = shape
    for pos in feature["positions"]:
        px, pz = pos["x"], pos["z"]

        # Calcular centro del cilindro según la cara
        if face in ("bottom", "top"):
            center = Vector(px, pz, face_z)
        elif face in ("front", "back"):
            center = Vector(px, face_z, pz)
        else:  # left, right
            center = Vector(face_z, px, pz)

        try:
            cylinder = Part.makeCylinder(radius, hole_depth, center, direction)
            result = result.cut(cylinder)
        except Exception as e:
            print(f"  hole ERROR en posición {pos}: {e} — se omite")

    return result


def apply_angle_cut(shape, feature):
    """Corta UNA cara extremo de la pieza con UN solo plano.

    El plano se inclina segun la lista 'tilts' (1 o 2 entradas). Con 2 entradas
    el plano es un inglete compuesto: una unica cara plana inclinada en dos ejes
    a la vez (no dos cortes encadenados). Se hace un solo booleano de corte.
    """
    face = feature["face"]
    tilts = feature.get("tilts", [])

    if face not in _FACE_MAP:
        print(f"  angle_cut: cara '{face}' no reconocida, se omite")
        return shape

    normal_axis, face_end = _FACE_MAP[face]

    bb = shape.BoundBox
    ranges = {
        "x": (bb.XMin, bb.XMax),
        "y": (bb.YMin, bb.YMax),
        "z": (bb.ZMin, bb.ZMax),
    }
    n_lo, n_hi = ranges[normal_axis]
    n_face = n_hi if face_end == "max" else n_lo
    outward = 1.0 if face_end == "max" else -1.0
    inward = -outward

    in_plane = [a for a in ("x", "y", "z") if a != normal_axis]

    # Pendiente y charnela por cada eje del plano de la cara (0 si no hay tilt)
    slope = {a: 0.0 for a in in_plane}
    hinge = {a: ranges[a][0] for a in in_plane}

    for tilt in tilts:
        s_axis = _AXIS_MAP.get(tilt["axis"])
        if s_axis is None or s_axis == normal_axis:
            print(f"  angle_cut: tilt axis '{tilt['axis']}' invalido para cara '{face}', se ignora")
            continue
        slope[s_axis] = math.tan(math.radians(tilt["angle"]))
        s_lo, s_hi = ranges[s_axis]
        hinge[s_axis] = s_hi if tilt["high_side"] == "max" else s_lo

    if all(s == 0.0 for s in slope.values()):
        return shape  # nada que cortar

    # n del plano de corte en funcion de las coordenadas in-plane (funcion afin)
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
        return Vector(c["x"], c["y"], c["z"])

    pts = [make_point(c, n_at(c)) for c in corners]
    pts.append(pts[0])

    # Extruir el plano hacia afuera (a lo largo del eje normal) para formar la herramienta
    out_dir = {"x": 0.0, "y": 0.0, "z": 0.0}
    out_dir[normal_axis] = outward
    extrude_vec = Vector(out_dir["x"], out_dir["y"], out_dir["z"]) * big

    try:
        tool = Part.Face(Part.makePolygon(pts)).extrude(extrude_vec)
        return shape.cut(tool)
    except Exception as e:
        print(f"  angle_cut ERROR: {e} — se omite")
        return shape


def apply_features(shape, features):
    """Aplica la lista de features al sólido y devuelve el sólido resultante."""
    for f in features:
        ftype = f["type"]
        print(f"  Aplicando feature: {ftype}")
        if ftype == "fillet":
            shape = apply_fillet(shape, f)
        elif ftype == "chamfer":
            shape = apply_chamfer(shape, f)
        elif ftype == "hole":
            shape = apply_hole(shape, f)
        elif ftype == "angle_cut":
            shape = apply_angle_cut(shape, f)
        else:
            print(f"  Feature '{ftype}' no implementada, se omite")
    return shape
