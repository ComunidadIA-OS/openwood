"""Normaliza la orientación de las piezas box a la convención canónica
length ≥ height ≥ width (ver CLAUDE.md, sección 'Normalización de orientación').

El objetivo es que TODAS las piezas box queden con su dimensión más grande
horizontal en el alzado, la segunda vertical, y la más pequeña hacia dentro
del papel. Esto da consistencia visual a los planos, consistencia para los
shaders procedurales de madera en el glTF, y un .FCStd predecible.

Las piezas `cylinder` no se tocan (no aplica).

Política de remapeo cuando hay rotación:
- `dimensions` se reordena a (L, H, W) descendente. Empates: orden estable
  (preserva el orden original de Gemini para reducir cambios innecesarios).
- `features` se remapean para que apunten a las caras/ejes correctos tras
  la rotación equivalente del sólido.
- `original_dimensions` se añade SOLO si hubo cambio (para no ensuciar JSONs
  que ya estaban canónicos).

Convención de ejes (compartida con feature_generator.py y views.py):
    eje X ↔ dimensión 'length'
    eje Y ↔ dimensión 'width'
    eje Z ↔ dimensión 'height'

    cara 'top'   = +Z         'bottom' = -Z
    cara 'back'  = +Y         'front'  = -Y
    cara 'right' = +X         'left'   = -X
"""
import copy
import warnings


AXIS_OF_DIM = {"length": "x", "width": "y", "height": "z"}
DIM_OF_AXIS = {"x": "length", "y": "width", "z": "height"}

# face -> (axis_label, sign):
#   axis_label en {x, y, z}; sign en {+1, -1}
FACE_TO_AXIS = {
    "right":  ("x", +1),
    "left":   ("x", -1),
    "back":   ("y", +1),
    "front":  ("y", -1),
    "top":    ("z", +1),
    "bottom": ("z", -1),
}
# Inverso: (axis_label, sign) -> face
AXIS_TO_FACE = {
    ("x", +1): "right",
    ("x", -1): "left",
    ("y", +1): "back",
    ("y", -1): "front",
    ("z", +1): "top",
    ("z", -1): "bottom",
}

# Para cada cara, qué eje físico es position.x y cuál es position.z.
# Mantener sincronizado con feature_generator.apply_hole.
POSITION_AXES = {
    "top":    ("x", "y"),  # face plane = XY; position.x → X, position.z → Y
    "bottom": ("x", "y"),
    "front":  ("x", "z"),  # face plane = XZ; position.x → X, position.z → Z
    "back":   ("x", "z"),
    "left":   ("y", "z"),  # face plane = YZ; position.x → Y, position.z → Z
    "right":  ("y", "z"),
}


# ── Cálculo del mapping ──────────────────────────────────────────────────────

def compute_mapping(dims):
    """Dado un dict de dimensiones {length, width, height} (Gemini), devuelve el
    mapeo canónico→Gemini que ordena las dimensiones de mayor a menor en el
    orden (length, height, width).

    Empates: sort estable rompe a favor del orden canónico (length > height >
    width). Esto hace la operación idempotente: una pieza ya canónica devuelve
    el mapeo identidad incluso cuando dos dimensiones son iguales.
    Devuelve dict {canonical_dim: gemini_dim}.
    """
    # Items en orden CANÓNICO (L, H, W) — el sort estable preserva ese orden
    # para empates, garantizando idempotencia.
    items = [
        ("length", dims["length"]),
        ("height", dims["height"]),
        ("width",  dims["width"]),
    ]
    sorted_items = sorted(items, key=lambda kv: -kv[1])
    canonical_order = ("length", "height", "width")  # L ≥ H ≥ W
    return {canon: gemini for canon, (gemini, _) in zip(canonical_order, sorted_items)}


def is_identity_mapping(mapping):
    return all(c == g for c, g in mapping.items())


def _invert(mapping):
    """canonical→Gemini → Gemini→canonical."""
    return {g: c for c, g in mapping.items()}


# ── Remapeos elementales ─────────────────────────────────────────────────────

def remap_face(gemini_face, mapping):
    """Convierte un nombre de cara en frame de Gemini a frame canónico."""
    g_axis, sign = FACE_TO_AXIS[gemini_face]
    g_dim = DIM_OF_AXIS[g_axis]
    # qué dim canónica corresponde a esa dim Gemini
    inv = _invert(mapping)
    c_dim = inv[g_dim]
    c_axis = AXIS_OF_DIM[c_dim]
    return AXIS_TO_FACE[(c_axis, sign)]


def remap_axis(gemini_axis_name, mapping):
    """Convierte un nombre de dimensión Gemini ('length'/'width'/'height') al
    nombre de dimensión canónica correspondiente."""
    inv = _invert(mapping)
    return inv[gemini_axis_name]


def remap_position(gemini_face, position, mapping, gemini_dims):
    """Reposiciona un agujero del frame de Gemini al canónico.

    Algoritmo:
      1. Reconstruye las coordenadas físicas 3D del punto en el frame de
         Gemini (incluye la coord del eje normal a la cara).
      2. Aplica el cambio de etiquetas de ejes → coordenadas físicas en
         frame canónico.
      3. Proyecta esas coordenadas a (position.x, position.z) según la
         nueva cara canónica.
    """
    g_x_axis, g_z_axis = POSITION_AXES[gemini_face]
    g_normal_axis, g_sign = FACE_TO_AXIS[gemini_face]

    # Paso 1: coords físicas en frame de Gemini.
    g_coords = {}
    g_coords[g_x_axis] = position["x"]
    g_coords[g_z_axis] = position["z"]
    g_normal_dim = DIM_OF_AXIS[g_normal_axis]
    g_normal_value = gemini_dims[g_normal_dim] if g_sign == +1 else 0
    g_coords[g_normal_axis] = g_normal_value

    # Paso 2: coords físicas en frame canónico.
    # canonical_axis = AXIS_OF_DIM[c_dim] ;  c_dim → g_dim = mapping[c_dim] ;
    # gemini_axis = AXIS_OF_DIM[g_dim]
    c_coords = {}
    for c_dim, g_dim in mapping.items():
        c_axis = AXIS_OF_DIM[c_dim]
        g_axis = AXIS_OF_DIM[g_dim]
        c_coords[c_axis] = g_coords[g_axis]

    # Paso 3: extraer position.x y position.z para la nueva cara.
    canonical_face = remap_face(gemini_face, mapping)
    c_x_axis, c_z_axis = POSITION_AXES[canonical_face]
    return {"x": c_coords[c_x_axis], "z": c_coords[c_z_axis]}


def remap_edge_group(group, mapping, piece_id=""):
    """Remapea un nombre de grupo de aristas (fillet/chamfer).

    - 'all', 'long_edges', 'short_edges' → intrínsecos, no cambian.
    - 'top_edges', 'bottom_edges' → dependen del eje height. Si tras la
      rotación el eje height de Gemini sigue siendo height en canónico,
      no cambian. Si no, no hay grupo canónico equivalente (no tenemos
      'right_edges' etc.) → fallback a 'all' con aviso.
    """
    if group in ("all", "long_edges", "short_edges"):
        return group

    inv = _invert(mapping)
    # qué dim canónica corresponde a la dim Gemini 'height'
    c_dim_for_gemini_height = inv["height"]
    if c_dim_for_gemini_height == "height":
        return group  # el eje height de Gemini sigue siendo height

    warnings.warn(
        f"[normalize] pieza '{piece_id}': edge_group '{group}' no se puede "
        f"remapear limpiamente (eje height de Gemini pasó a ser '{c_dim_for_gemini_height}'). "
        f"Cae a 'all'."
    )
    return "all"


# ── Remapeo de features ──────────────────────────────────────────────────────

def remap_feature(feature, mapping, gemini_dims, piece_id=""):
    """Devuelve una copia del feature con todas las referencias remapeadas."""
    f = copy.deepcopy(feature)
    ftype = f["type"]

    if ftype in ("fillet", "chamfer"):
        f["edges"] = remap_edge_group(f["edges"], mapping, piece_id)

    elif ftype == "hole":
        f["face"] = remap_face(f["face"], mapping)
        f["positions"] = [
            remap_position(feature["face"], pos, mapping, gemini_dims)
            for pos in feature["positions"]
        ]

    elif ftype == "angle_cut":
        f["face"] = remap_face(f["face"], mapping)
        new_tilts = []
        for tilt in f["tilts"]:
            new_tilts.append({
                "axis": remap_axis(tilt["axis"], mapping),
                "angle": tilt["angle"],
                "high_side": tilt["high_side"],  # invariante: la permutación no invierte signos
            })
        f["tilts"] = new_tilts

    return f


# ── API principal ────────────────────────────────────────────────────────────

def normalize_piece(piece):
    """Normaliza una pieza: si es box y no está canónica, reordena dimensions
    y remapea features. Cylinders y boxes ya canónicas se devuelven intactas
    (cylinder devuelve copia profunda, box canónica devuelve copia profunda).

    Si hubo cambio, añade `original_dimensions` con los valores de Gemini.

    Devuelve un nuevo dict (no muta el original).
    """
    p = copy.deepcopy(piece)

    if p.get("shape") != "box":
        return p

    dims = p["dimensions"]
    mapping = compute_mapping(dims)

    if is_identity_mapping(mapping):
        return p

    # Aplicar la normalización
    p["original_dimensions"] = copy.deepcopy(dims)
    p["dimensions"] = {
        canon: dims[gemini] for canon, gemini in mapping.items()
    }

    new_features = []
    for feat in p.get("features", []):
        new_features.append(remap_feature(feat, mapping, dims, p.get("piece_id", "")))
    p["features"] = new_features

    return p


def normalize_furniture(data):
    """Normaliza todas las piezas del JSON de mueble. Devuelve un nuevo dict."""
    d = copy.deepcopy(data)
    d["pieces"] = [normalize_piece(p) for p in d["pieces"]]
    return d
