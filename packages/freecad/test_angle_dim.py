"""Macro de diagnóstico — `DrawViewDimension Type="Angle"` con cosmetic
edge como referencia, para anotar angle_cut.

Setup: caja 230×40×40 (como la `pata` del Stool_A) con angle_cut 5° en
las dos caras X (right/left). En Front view la silueta es un
paralelogramo inclinado 5°.

Objetivo: medir 5° (el ángulo del JSON, no su complementario 85°) entre
la arista derecha inclinada y una cosmetic vertical de referencia
añadida en el vértice inferior-derecho.

Preguntas a resolver:
  1. ¿Cómo nombrar la cosmetic edge en `References2D`?
     - Continuación de "Edge<N>" después de las visibles
     - "CosmeticEdge<N>" con prefijo distinto
     - Tag UUID
     - Algo más
  2. ¿La cota mide 5° o 85°? (Si mide 85, ¿hay forma de elegir cuál?)
  3. Si nada funciona, ¿hay otro Type ("Angle3Pt"?) que sirva?
"""
import sys, os, math, time

sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood\..")

import FreeCAD
import FreeCADGui
import Part
import TechDraw

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets


def _process_events():
    app = QtWidgets.QApplication.instance()
    if app:
        app.processEvents()


def _wait_for_view(view, timeout=10.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            if view.getVisibleEdges():
                return True
        except Exception:
            pass
        _process_events()
        time.sleep(0.05)
    return False


# ── Pieza: caja 230×40×40 con dos angle_cut 5° en faces right/left ──────────

print("=" * 72)
print(" TEST ANGLE DIM API")
print("=" * 72)

doc = FreeCAD.newDocument("TestAngleDim")

# Caja base, esquina en origin → (230, 40, 40).
box = doc.addObject("Part::Box", "Stock")
box.Length, box.Width, box.Height = 230, 40, 40
doc.recompute()

# Construir el plano de corte derecho (face=right, X=230, tilt sobre eje
# height/Z, high_side=min → el lado Z=0 mantiene material completo, el lado
# Z=40 se corta hacia atrás).
ANGLE_DEG = 5.0
tan_a = math.tan(math.radians(ANGLE_DEG))

# Boole para el corte derecho: una caja extra que cubre la parte a quitar.
# La parte a quitar arranca desde el plano X = 230 - tan_a * Z y va hacia +X.
# Para boole, una caja que vaya de (230, -10, 0) a (260, 50, 40) con un
# placement rotado por -5° alrededor del eje Y... mejor uso Part.makePlane.
cut_right = doc.addObject("Part::Box", "CutR")
cut_right.Length, cut_right.Width, cut_right.Height = 40, 60, 40
cut_right.Placement = FreeCAD.Placement(
    FreeCAD.Vector(230, -10, 0),
    FreeCAD.Rotation(FreeCAD.Vector(0, 1, 0), -ANGLE_DEG),
)
doc.recompute()

step1 = doc.addObject("Part::Cut", "Step1")
step1.Base = box
step1.Tool = cut_right
doc.recompute()

# Corte izquierdo simétrico (face=left, X=0, high_side=max → el lado Z=40
# mantiene material, Z=0 se corta hacia atrás).
cut_left = doc.addObject("Part::Box", "CutL")
cut_left.Length, cut_left.Width, cut_left.Height = 40, 60, 40
cut_left.Placement = FreeCAD.Placement(
    FreeCAD.Vector(0 - 40, -10, 0),
    FreeCAD.Rotation(FreeCAD.Vector(0, 1, 0), ANGLE_DEG),
)
doc.recompute()

leg = doc.addObject("Part::Cut", "Leg")
leg.Base = step1
leg.Tool = cut_left
doc.recompute()
print(f"  Pieza creada: {leg.Label}, Shape OK = {not leg.Shape.isNull()}")

# ── Página + Front view ─────────────────────────────────────────────────────

page = doc.addObject("TechDraw::DrawPage", "Page")
template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
template.Template = os.path.join(
    r"C:\Users\Oscar\Desktop\OpenWood",
    "freecad_generator", "drawings", "templates",
    "A4_Landscape_ISO5457_minimal.svg",
)
page.Template = template

view = doc.addObject("TechDraw::DrawViewPart", "FrontView")
view.Source = [leg]
view.Direction  = FreeCAD.Vector(0, -1, 0)
view.XDirection = FreeCAD.Vector(1, 0, 0)
view.Scale = 0.5    # escala visible en A4
view.X, view.Y = 148.5, 105.0
page.addView(view)
doc.recompute()
_wait_for_view(view)

# ── Inventario de aristas visibles ──────────────────────────────────────────

print("\n" + "─" * 72)
print(" Aristas visibles en Front view (silueta del paralelogramo)")
print("─" * 72)

for i, edge in enumerate(view.getVisibleEdges()):
    try:
        if edge.Closed:
            continue
        # Para una arista lineal, slope = (Y2-Y1)/(X2-X1) si X1≠X2.
        verts = edge.Vertexes
        if len(verts) < 2:
            continue
        p1 = verts[0].Point
        p2 = verts[-1].Point
        dx, dy = p2.x - p1.x, p2.y - p1.y
        if abs(dx) < 0.001:
            kind = "vertical"
        elif abs(dy) < 0.001:
            kind = "horizontal"
        else:
            slope_deg = math.degrees(math.atan2(dy, dx))
            kind = f"tilted slope={slope_deg:.2f}°"
        print(f"  [{i}] L={edge.Length:.2f}  p1=({p1.x:.2f},{p1.y:.2f})  "
              f"p2=({p2.x:.2f},{p2.y:.2f})  {kind}")
    except Exception as e:
        print(f"  [{i}] error: {e}")

# Identificar tilted edges (skip horizontal and vertical) — la derecha es
# la que tenga X mayor en sus vértices
tilted_edges = []
for i, edge in enumerate(view.getVisibleEdges()):
    try:
        if edge.Closed:
            continue
        verts = edge.Vertexes
        if len(verts) < 2:
            continue
        p1 = verts[0].Point
        p2 = verts[-1].Point
        dx, dy = p2.x - p1.x, p2.y - p1.y
        if abs(dx) > 0.001 and abs(dy) > 0.001:
            # No horizontal y no vertical → tilted
            mid_x = (p1.x + p2.x) / 2
            tilted_edges.append((i, edge, mid_x))
    except Exception:
        pass

if not tilted_edges:
    print("\n  No se encontró ninguna arista inclinada. Aborto.")
else:
    # Right tilted = la de mid_x mayor
    tilted_edges.sort(key=lambda t: -t[2])
    right_tilted_idx_0based, right_tilted_edge, _ = tilted_edges[0]
    print(f"\n  Tilted edge DERECHA: Edge{right_tilted_idx_0based}  "
          f"(0-based)")
    # Endpoint inferior (menor Y) — vértice de referencia para la cosmetic
    verts = right_tilted_edge.Vertexes
    p_low = min((v.Point for v in verts), key=lambda p: p.y)
    p_high = max((v.Point for v in verts), key=lambda p: p.y)
    print(f"  Endpoint inferior: ({p_low.x:.2f}, {p_low.y:.2f})  "
          f"superior: ({p_high.x:.2f}, {p_high.y:.2f})")

    # ── Cosmetic vertical de referencia ──────────────────────────────────────
    # World coords (pre-scale), arranca en el endpoint inferior y va vertical
    # de longitud igual a la arista tilted, hacia arriba (en +Y view-local).
    print("\n" + "─" * 72)
    print(" Añadir cosmetic vertical en endpoint inferior del tilted edge")
    print("─" * 72)
    # Las cosmetic lines toman world coords (pre-scale), igual que en el hole.
    inv_scale = 1.0 / float(view.Scale)
    p_low_world = FreeCAD.Vector(p_low.x * inv_scale, p_low.y * inv_scale, 0)
    arm_world = right_tilted_edge.Length * inv_scale
    cosmetic_top_world = FreeCAD.Vector(
        p_low_world.x, p_low_world.y + arm_world, 0
    )
    tag = view.makeCosmeticLine(p_low_world, cosmetic_top_world)
    doc.recompute()
    _process_events()
    cosmetic_count = len(view.CosmeticEdges)
    print(f"  Tag: {tag!r}")
    print(f"  view.CosmeticEdges count: {cosmetic_count}")
    visible_count = len(view.getVisibleEdges())
    print(f"  view.getVisibleEdges() count: {visible_count}")

    # ── Probar varios nombres para la cosmetic en References2D ──────────────
    print("\n" + "─" * 72)
    print(" Probar nombres de la cosmetic edge en References2D + Type=Angle")
    print("─" * 72)

    candidates = []
    # 1. Edge<N> continuando el numbering tras las visibles
    candidates.append(f"Edge{visible_count}")
    candidates.append(f"Edge{visible_count - 1}")
    candidates.append(f"Edge{visible_count + 1}")
    # 2. Prefijo distinto
    candidates.append(f"CosmeticEdge{cosmetic_count - 1}")
    candidates.append(f"CosmeticEdge{cosmetic_count}")
    candidates.append(f"CosmeticEdge0")
    candidates.append(f"CosmeticEdge1")
    # 3. Tag UUID
    candidates.append(tag)

    # Probar cada nombre con un Type="Angle" entre tilted derecha y la cosmetic
    for j, cosmetic_name in enumerate(candidates):
        try:
            dim = doc.addObject("TechDraw::DrawViewDimension",
                                f"DimAng_{j}")
            dim.Type = "Angle"
            dim.References2D = [
                (view, f"Edge{right_tilted_idx_0based}"),
                (view, cosmetic_name),
            ]
            doc.recompute()
            _process_events()
            try:
                rv = float(dim.getRawValue())
                txt = dim.getText()
                print(f"  {cosmetic_name!r:35s} → raw={rv:7.3f}  text={txt!r}")
            except Exception as e:
                print(f"  {cosmetic_name!r:35s} → error reading: "
                      f"{type(e).__name__}: {e}")
        except Exception as e:
            print(f"  {cosmetic_name!r:35s} → error creating: "
                  f"{type(e).__name__}: {e}")

    # ── Por si nada funciona: probar Type="Angle3Pt" con vértices ───────────
    print("\n" + "─" * 72)
    print(" Probar Type=Angle3Pt con 3 vértices (alternativa)")
    print("─" * 72)
    try:
        # Type Angle3Pt necesita 3 vertex references. Necesitaríamos cosmetic
        # vertices para el reference vertical. Aquí solo probamos con 2 vis
        # vertices de la pieza + 1 cosmetic vertex.
        v_top = view.makeCosmeticVertex(cosmetic_top_world)
        doc.recompute()
        print(f"  cosmetic vertex tag: {v_top!r}")
        vertex_count = len(view.CosmeticVertexes)
        visible_v_count = len(view.getVisibleVertexes())
        print(f"  CosmeticVertexes count: {vertex_count}, "
              f"VisibleVertexes count: {visible_v_count}")
        # Necesitaríamos también vertices para los endpoints del tilted edge,
        # pero esos serían parte de los visible vertexes. Hay que mapearlos.
    except Exception as e:
        print(f"  makeCosmeticVertex falla: {e}")

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — abre la Page y dime:")
print(" - ¿Qué nombre de cosmetic edge da raw ≈ 5° (o 85°) en la cota?")
print(" - ¿Aparece visualmente el arco de la cota en el plano?")
print("=" * 72)
