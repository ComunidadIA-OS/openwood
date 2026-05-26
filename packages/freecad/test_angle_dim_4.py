"""Test final — Angle3Pt con cosmetic vertex como A, ahora CON page.addView.

Hallazgos previos (test_angle_dim_3.py):
  - `page.addView(dim)` resuelve references; sin él, todo da `nan`.
  - `Type="Angle"` y `Type="Angle3Pt"` funcionan con visible edges/vertices.
  - `makeCosmeticVertex` incrementa `getVisibleVertexes()` de 4 → 5,
    sugiriendo que el cosmetic vertex es indexable como `Vertex4` (0-based).

Setup: pata real (parallelogramo limpio), cosmetic vertex A verticalmente
sobre B, Angle3Pt[A,B,C] CON page.addView. Si mide 5° → camino ganador.
"""
import sys, os, math, time

sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
import Part
import TechDraw

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets

from freecad_generator.generators.box_generator import generate_box
from freecad_generator.generators.feature_generator import apply_features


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


print("=" * 72)
print(" TEST ANGLE DIM FASE 4 — Angle3Pt + cosmetic vertex + page.addView")
print("=" * 72)

doc = FreeCAD.newDocument("TestAngleDim4")

PIECE = {
    "piece_id": "pata",
    "name": "Pata",
    "shape": "box",
    "dimensions": {"length": 230, "height": 40, "width": 40},
    "features": [
        {"type": "angle_cut", "face": "right",
         "tilts": [{"axis": "height", "angle": 5, "high_side": "min"}]},
        {"type": "angle_cut", "face": "left",
         "tilts": [{"axis": "height", "angle": 5, "high_side": "max"}]},
    ],
}
obj = generate_box(doc, PIECE)
obj.Shape = apply_features(obj.Shape, PIECE["features"])
doc.recompute()

page = doc.addObject("TechDraw::DrawPage", "Page")
template = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
template.Template = os.path.join(
    r"C:\Users\Oscar\Desktop\OpenWood",
    "freecad_generator", "drawings", "templates",
    "A4_Landscape_ISO5457_minimal.svg",
)
page.Template = template

view = doc.addObject("TechDraw::DrawViewPart", "FrontView")
view.Source = [obj]
view.Direction  = FreeCAD.Vector(0, -1, 0)
view.XDirection = FreeCAD.Vector(1, 0, 0)
view.Scale = 0.5
view.X, view.Y = 148.5, 105.0
page.addView(view)
doc.recompute()
_wait_for_view(view)

# B = Vertex1 (corner inferior-derecho): (111.5, -20) paper
# C = Vertex2 (corner superior-derecho): (115, 20) paper
B_paper = FreeCAD.Vector(111.5, -20.0, 0)
B_idx = 1
C_idx = 2

# Cosmetic vertex A: en paper sería (B.x, B.y + edge_length) ≈ (111.5, 20.15)
# Como cosmetic toma world (pre-scale), multiplicamos por inv_scale.
inv_scale = 1.0 / float(view.Scale)
edge_len_paper = 40.15
A_world = FreeCAD.Vector(
    B_paper.x * inv_scale,
    (B_paper.y + edge_len_paper) * inv_scale,
    0,
)
tag_A = view.makeCosmeticVertex(A_world)
doc.recompute()
_process_events()

vis_v_count_after = len(view.getVisibleVertexes())
cosm_v_count = len(view.CosmeticVertexes)
print(f"  Cosmetic vertex tag: {tag_A!r}")
print(f"  VisibleVertexes count tras makeCosmeticVertex: {vis_v_count_after}")
print(f"  CosmeticVertexes count: {cosm_v_count}")

# ── Probar varios naming para A en References2D, todos con page.addView ─────

print("\n" + "─" * 72)
print(" Angle3Pt [A, B=Vertex1, C=Vertex2] con varios nombres de A")
print("─" * 72)

# Posiciones distintas en el plano para distinguirlos visualmente
positions = [
    (-40, -40), (-40, 0), (-40, 40),
    (-80, -40), (-80, 0), (-80, 40),
]

candidates = [
    # Continuación tras 4 visibles. Vertex4 sería la 5ª, donde el cosmetic
    # debería estar si comparte el indexing.
    "Vertex4",
    "Vertex5",
    # Prefijo distinto
    "CosmeticVertex0",
    "CosmeticVertex1",
    # Tag UUID
    tag_A,
    # Y el de antes (Vertex0) como control — debería medir 95° otra vez
    "Vertex0",
]

for j, A_name in enumerate(candidates):
    try:
        dim = doc.addObject("TechDraw::DrawViewDimension",
                            f"DimAng3_{j}_{A_name.replace('-','')[:8]}")
        dim.Type = "Angle3Pt"
        dim.References2D = [
            (view, A_name),
            (view, f"Vertex{B_idx}"),
            (view, f"Vertex{C_idx}"),
        ]
        dim.X, dim.Y = positions[j]
        page.addView(dim)        # ← clave (descubrimiento de fase 3)
        doc.recompute()
        _process_events()
        time.sleep(0.2)
        _process_events()
        try:
            rv = float(dim.getRawValue())
            txt = dim.getText()
            tag_short = A_name[:20] + ("..." if len(A_name) > 20 else "")
            print(f"  A={tag_short!r:25s} → raw={rv:8.3f}  text={txt!r}")
        except Exception as e:
            print(f"  A={A_name!r}: error reading: {e}")
    except Exception as e:
        print(f"  A={A_name!r}: error creating: {e}")

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — abre la Page y dime cuál mide ≈5° (y dónde está visualmente)")
print("=" * 72)
