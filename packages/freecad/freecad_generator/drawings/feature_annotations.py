"""Anotaciones de features en los planos.

Estado (2026-05-25):
- **hole** (Fase A): cruz centerline + cota nativa de diámetro vía
  `DrawViewDimension(Type="Diameter")`. Implementado y activo.
- **fillet/chamfer/angle_cut**: pendiente.

Cada función toma el doc, la página, el proj group, la pieza source, el
dict de la pieza JSON y la feature concreta, y añade al plano la
anotación correspondiente. El orquestador `add_feature_annotations`
itera `piece["features"]` y hace dispatch por tipo.

Notas técnicas críticas (ver detalle en CLAUDE.md, sección
"DESBLOQUEADO 2026-05-25" + "Cota de diámetro nativa"):

- TechDraw calcula la geometría proyectada del view de forma asíncrona;
  hay que esperar con `_wait_for_view` antes de buscar el círculo.
- `References2D` usa `Edge<N>` con **N 0-BASED**. Iteramos
  `getVisibleEdges()` con `enumerate(start=0)` y usamos ese índice
  directamente — sin sumar 1. Si pasas el N erróneo, TechDraw warnea
  "2D references are corrupt (N)" y `getRawValue()` devuelve 0.
- `page.addView(dim)` es obligatorio para renderizar.
- `dim.X`/`dim.Y` posicionan el texto en view-local Y-UP (positivo Y =
  arriba visualmente). Misma convención que `view.makeCosmeticLine`.
- `dim.MeasuredValue` no existe: lectura vía `dim.getRawValue()`
  (float, mm) o `dim.getText()` (string formateado).
"""
import math
import time

import FreeCAD
import TechDraw

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets


# ── Flags de activación por tipo ────────────────────────────────────────────
ENABLE_HOLE_ANNOTATIONS = True
ENABLE_ANGLE_CUT_ANNOTATIONS = True


# Mapeo cara canónica → tipo de vista del ProjGroup que muestra el círculo
# del agujero como tal. La cara opuesta proyecta al mismo plano y comparte
# vista.
FACE_TO_VIEW = {
    "top":    "Top",
    "bottom": "Top",
    "front":  "Front",
    "back":   "Front",
    "left":   "Right",
    "right":  "Right",
}

# Tolerancia de match de radio proyectado (mm en el papel)
_RADIUS_TOL = 0.5


# ── Helpers de bajo nivel ────────────────────────────────────────────────────

def _process_events():
    app = QtWidgets.QApplication.instance()
    if app:
        app.processEvents()


def _wait_for_view(view, timeout=10.0):
    """Espera a que TechDraw termine el HLR de `view` y devuelve sus
    aristas visibles proyectadas."""
    start = time.time()
    while time.time() - start < timeout:
        try:
            edges = view.getVisibleEdges()
            if edges:
                return edges
        except Exception:
            pass
        _process_events()
        time.sleep(0.05)
    try:
        return view.getVisibleEdges()
    except Exception:
        return []


def _get_view(proj, view_type):
    """Front es `proj.Anchor`; Top/Right se buscan en `proj.Views`."""
    if view_type == "Front":
        return proj.Anchor
    for v in getattr(proj, "Views", []):
        if getattr(v, "Type", None) == view_type:
            return v
    return None


def _safe_curve(edge):
    """Devuelve `edge.Curve` o `None`. FreeCAD lanza `TypeError: undefined
    curve type` para algunas aristas generadas por operaciones booleanas
    (cortes de agujero, etc.), así que envolvemos el acceso."""
    try:
        return edge.Curve
    except Exception:
        return None


def _edge_radius(edge):
    """Devuelve el radio de una arista circular cerrada, o None.

    Estrategia:
      1) Si `edge.Curve` es Circle, usar `.Radius` directamente.
      2) Fallback por LONGITUD: si la arista es cerrada, `R = L/(2π)`
         + verificación con bounding box (dos dims ≈ 2R, una ≈ 0).
         Funciona aunque la booleana haya dejado un curve type
         "indefinido" que tira excepción al acceder a `.Curve`.
    """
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
    """Devuelve `(idx_0based, edge)` del primer círculo cerrado proyectado
    cuyo radio coincide (mm en el papel). Si no hay match: `(None, None)`.

    **IMPORTANTE — 0-based.** `References2D` de `DrawViewDimension` usa
    `Edge<N>` con N 0-based; el índice devuelto aquí se pasa directamente
    como `f"Edge{idx}"` sin sumar 1.
    """
    for idx, edge in enumerate(view.getVisibleEdges()):
        r = _edge_radius(edge)
        if r is None:
            continue
        if abs(r - expected_radius_2d) <= tol:
            return idx, edge
    return None, None


# ── annotate_hole ────────────────────────────────────────────────────────────

def annotate_hole(doc, page, proj, source_obj, piece, feature, ortho_scale):
    """Añade al plano la cota de diámetro nativa + cruz centerline
    cosmetic para un agujero.

    Para múltiples agujeros idénticos (positions[] con N > 1), MVP:
    anotamos solo el primer círculo proyectado, con prefijo "N×" en el
    texto de la cota. Phase B futura: cotas de posición por agujero.
    """
    face     = feature["face"]
    diameter = feature["diameter"]
    subtype  = feature.get("subtype", "blind")
    positions = feature.get("positions", [])
    n = len(positions)

    view_type = FACE_TO_VIEW.get(face)
    if view_type is None:
        print(f"  hole: cara '{face}' desconocida, anotación omitida")
        return []

    view = _get_view(proj, view_type)
    if view is None:
        print(f"  hole {face} ⌀{diameter}: vista {view_type} no existe — "
              f"anotación omitida")
        return []

    _wait_for_view(view)

    # ── Localizar el círculo proyectado (0-based para References2D) ─────────
    expected_radius_2d = diameter / 2 * ortho_scale
    idx_0based, circle_edge = _find_circle_0based(view, expected_radius_2d)

    if circle_edge is None:
        print(f"  hole {face} ⌀{diameter}: círculo no localizado en "
              f"vista {view_type} (radio esperado "
              f"{expected_radius_2d:.2f} mm) — anotación omitida")
        return []

    # Centro y radio del círculo en mm de PAPEL (post-scale del proj group).
    # IMPORTANTE: `edge.BoundBox` de un edge proyectado devuelve mm de
    # PAPEL, pero `view.makeCosmeticLine` en un DrawProjGroupItem espera
    # mm WORLD (pre-scale). Por eso conservamos las dos coords —
    # paper para dim.X/Y, world para las cosmetic lines.
    bb = circle_edge.BoundBox
    cx_paper = (bb.XMin + bb.XMax) / 2
    cy_paper = (bb.YMin + bb.YMax) / 2
    r_paper  = circle_edge.Length / (2 * math.pi)

    inv_scale = 1.0 / float(ortho_scale)
    cx_world = cx_paper * inv_scale
    cy_world = cy_paper * inv_scale
    r_world  = diameter / 2   # más directo que r_paper * inv_scale

    added = []

    # ── Cruz centerline (2 cosmetic lines, estilo dashed) ───────────────────
    # Coords en WORLD (pre-scale) porque eso es lo que espera
    # makeCosmeticLine en un DrawProjGroupItem.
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
                fmt["style"] = 2          # discontinuo (estilo centerline)
                fmt["weight"] = 0.25
                ce.Format = fmt
        added.extend([tag_h, tag_v])
    except Exception as e:
        print(f"  hole {face} ⌀{diameter}: cruz centerline falló ({e})")

    # ── Cota de diámetro nativa ─────────────────────────────────────────────
    try:
        dim = doc.addObject("TechDraw::DrawViewDimension",
                            f"Dim_hole_{face}")
        dim.Type = "Diameter"
        dim.References2D = [(view, f"Edge{idx_0based}")]

        # Posición del texto: NE del centro del círculo, fuera del propio
        # círculo. La flecha la calcula TechDraw automáticamente.
        # dim.X/dim.Y van en mm de PAPEL (post-scale) — al revés que las
        # cosmetic lines.
        offset_paper = max(r_paper * 2.5, 25.0)
        dim.X = cx_paper + offset_paper * math.cos(math.radians(45))
        dim.Y = cy_paper + offset_paper * math.sin(math.radians(45))

        # FormatSpec con prefijo "n× " y sufijo " PASANTE" / " ↧depth".
        # %.0w = Quantity con 0 decimales (ej. "⌀20 mm").
        prefix = f"{n}× " if n > 1 else ""
        if subtype == "through":
            suffix = " PASANTE"
        else:
            depth = feature.get("depth", 0)
            suffix = f" ↧{int(round(depth))}"
        dim.FormatSpec = f"{prefix}⌀%.0w{suffix}"

        page.addView(dim)
        added.append(dim)
        print(f"  hole {face} ⌀{diameter} ({subtype}, {n}×): "
              f"dim Edge{idx_0based} @ ({float(dim.X):.1f},"
              f"{float(dim.Y):.1f}) spec='{dim.FormatSpec}'")
    except Exception as e:
        print(f"  hole {face} ⌀{diameter}: fallo creando dim: "
              f"{type(e).__name__}: {e}")

    return added


# ── annotate_angle_cut ───────────────────────────────────────────────────────

def _vertex_index_for_point(view, pt, tol=0.01):
    """Busca el índice 0-based de un visible vertex que coincida con `pt`
    (un Vector en view-local). None si no hay match."""
    for i, vp in enumerate(view.getVisibleVertexes()):
        if abs(vp.x - pt.x) < tol and abs(vp.y - pt.y) < tol:
            return i
    return None


def annotate_angle_cut(doc, page, proj, source_obj, piece, feature, ortho_scale):
    """Añade cota nativa de ángulo (Angle3Pt) sobre el corte inclinado.

    Pipeline (verificado 2026-05-25 con `test_angle_dim_5.py`):
      1. Determinar la vista que muestra el plano del corte según
         (face, tilts[0].axis) — MVP: solo `right/left + height` (Front view).
      2. Localizar la arista proyectada del corte (la silueta de la cara
         cortada, que tras el booleano es una línea inclinada en el view).
      3. Identificar B (anchor, lado del `high_side`) y C (extremo movido)
         como dos endpoints del tilted edge.
      4. Crear un cosmetic vertex A en la posición donde ESTARÍA el extremo
         si el corte fuera cuadrado — perpendicular a la cara, a distancia
         igual al lado de la pieza.
         Convención: `makeCosmeticVertex` usa Y-DOWN (input.Y = -paper.Y).
      5. `DrawViewDimension Type="Angle3Pt"` con
         References2D=[Vertex_A, Vertex_B, Vertex_C] — apex en B, mide
         el ángulo entre BA (vertical "ideal") y BC (tilted real).
         Resultado: 5° = el ángulo del JSON.

    Para múltiples cuts en la misma pieza (típico: pata con cuts en
    `right` + `left`), `add_feature_annotations` llama a esta función una
    vez por feature → dos dims, una por cada cut.
    """
    face = feature["face"]
    tilts = feature.get("tilts", [])
    if len(tilts) != 1:
        print(f"  angle_cut {face}: solo se soporta 1 tilt por feature, "
              f"got {len(tilts)}. Omitido.")
        return []
    tilt = tilts[0]
    axis      = tilt["axis"]
    angle_deg = tilt["angle"]
    high_side = tilt["high_side"]

    # ── MVP: solo face right/left + axis height → Front view ───────────────
    # Para otras combinaciones (top/bottom, front/back, otros axes), la
    # mecánica es análoga pero con el view y la dirección de A distintos.
    # Cuando aparezca una pieza con esos casos, añadimos los elif aquí.
    if not (face in ("right", "left") and axis == "height"):
        print(f"  angle_cut {face}/{axis}: combinación no soportada todavía,"
              f" omitida (TODO en feature_annotations.py)")
        return []

    view = _get_view(proj, "Front")
    if view is None:
        print(f"  angle_cut {face}: vista Front no existe, omitida")
        return []
    _wait_for_view(view)

    # ── Localizar la tilted edge correspondiente a la cara ─────────────────
    # En Front view la pieza tras el cut es un paralelogramo (o trapecio):
    # 2 horizontales (top/bottom) + 2 tilted (left/right) = 4 silhouette.
    # La tilted derecha tiene el mayor mid X; la izquierda, el menor.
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
        print(f"  angle_cut {face}: no se encontraron tilted edges en Front")
        return []

    if face == "right":
        tilted_edges.sort(key=lambda t: -t[2])   # mayor mid_x primero
    else:  # left
        tilted_edges.sort(key=lambda t: t[2])    # menor mid_x primero

    _, cut_edge, _, p1, p2 = tilted_edges[0]

    # ── Identificar B (anchor) y C (extremo movido) según high_side ──────
    # high_side="min" → anchor está en Y mínimo (visualmente abajo).
    # high_side="max" → anchor está en Y máximo (arriba).
    if high_side == "min":
        if p1.y < p2.y:
            B_pt, C_pt = p1, p2
        else:
            B_pt, C_pt = p2, p1
        a_y_dir = +1   # A va hacia arriba de B
    else:  # max
        if p1.y > p2.y:
            B_pt, C_pt = p1, p2
        else:
            B_pt, C_pt = p2, p1
        a_y_dir = -1   # A va hacia abajo de B

    B_idx = _vertex_index_for_point(view, B_pt)
    C_idx = _vertex_index_for_point(view, C_pt)
    if B_idx is None or C_idx is None:
        print(f"  angle_cut {face}: no se pudo mapear B={B_pt} o C={C_pt} "
              f"a Vertex<N> en getVisibleVertexes")
        return []

    # ── Cosmetic vertex A en la posición "corte cuadrado hipotético" ─────
    # A está perpendicular al face, a distancia ≈ longitud del tilted edge.
    # Para face=right/left (cara X), perpendicular es el eje Y view (vertical).
    #
    # Convención de coords en DrawProjGroupItem para makeCosmeticVertex
    # (descubierta empíricamente 2026-05-25):
    #   - Input se interpreta en WORLD coords (pre-scale del proj group),
    #     con Y-DOWN.
    #   - Renderiza en paper como: (input.X * ortho_scale, -input.Y * ortho_scale).
    # Mientras que `getVisibleVertexes` devuelve PAPER coords (post-scale).
    # Por tanto, hay que CONVERTIR el paper-Y deseado a world Y-DOWN antes
    # de pasarlo a makeCosmeticVertex.
    edge_len_paper = cut_edge.Length
    A_paper_y = B_pt.y + a_y_dir * edge_len_paper
    inv_scale = 1.0 / float(ortho_scale)
    A_input = FreeCAD.Vector(B_pt.x * inv_scale, -A_paper_y * inv_scale, 0)

    visible_count_before = len(view.getVisibleVertexes())
    try:
        view.makeCosmeticVertex(A_input)
    except Exception as e:
        print(f"  angle_cut {face}: makeCosmeticVertex falló ({e})")
        return []
    doc.recompute()
    _process_events()
    A_idx = visible_count_before     # el nuevo cosmetic queda al final

    # ── Crear el DrawViewDimension Angle3Pt ──────────────────────────────
    try:
        dim = doc.addObject("TechDraw::DrawViewDimension",
                            f"DimAng_{piece['piece_id']}_{face}")
        dim.Type = "Angle3Pt"
        dim.References2D = [
            (view, f"Vertex{A_idx}"),
            (view, f"Vertex{B_idx}"),
            (view, f"Vertex{C_idx}"),
        ]
        # Posición del label CERCA de B (apex), donde la flecha apunta.
        # Offsets proporcionales a edge_len_paper para acomodar ángulos
        # de 2+ dígitos sin que el texto se solape con el leader:
        # - outward_x: ~0.7×edge en X hacia afuera del piece
        # - Y offset: ~0.4×edge encima de B en paper absoluto
        # Mínimos (5 y 3 mm) para que el caso pequeño (5° en piezas
        # cortas) siga igual de cerca del corner.
        outward_mag = max(edge_len_paper * 0.7, 5.0)
        outward_x = +outward_mag if face == "right" else -outward_mag
        y_offset = max(edge_len_paper * 0.4, 3.0)
        dim.X = B_pt.x + outward_x
        dim.Y = B_pt.y + y_offset
        # FormatSpec con 0 decimales — TechDraw añade automáticamente el °.
        dim.FormatSpec = "%.0w"
        page.addView(dim)
        doc.recompute()
        _process_events()
        try:
            rv = float(dim.getRawValue())
            print(f"  angle_cut {face} {angle_deg}° ({high_side}): "
                  f"dim Angle3Pt[V{A_idx},V{B_idx},V{C_idx}] @ "
                  f"({float(dim.X):.1f},{float(dim.Y):.1f}) measured={rv:.2f}°")
        except Exception:
            print(f"  angle_cut {face} {angle_deg}°: dim creado pero "
                  f"getRawValue falló")
        return [dim]
    except Exception as e:
        print(f"  angle_cut {face}: error creando dim: "
              f"{type(e).__name__}: {e}")
        return []


# ── Orquestador ──────────────────────────────────────────────────────────────

def add_feature_annotations(doc, page, proj, source_obj, piece, ortho_scale):
    """Itera `piece["features"]` y añade las anotaciones de cada feature.

    Estado actual (2026-05-25):
      - hole: cruz centerline + cota nativa de diámetro (Fase A completa).
      - angle_cut: cota nativa de ángulo con arco vía Angle3Pt + cosmetic
        vertex (MVP solo face=right/left + axis=height en Front view).
      - fillet/chamfer: pendiente.
    """
    added = []
    for feature in piece.get("features", []):
        ftype = feature.get("type")
        if ftype == "hole" and ENABLE_HOLE_ANNOTATIONS:
            added.extend(annotate_hole(
                doc, page, proj, source_obj, piece, feature, ortho_scale,
            ))
        elif ftype == "angle_cut" and ENABLE_ANGLE_CUT_ANNOTATIONS:
            added.extend(annotate_angle_cut(
                doc, page, proj, source_obj, piece, feature, ortho_scale,
            ))
        # else: fillet/chamfer → fase siguiente.

    if added:
        doc.recompute()
        _process_events()
    return added
