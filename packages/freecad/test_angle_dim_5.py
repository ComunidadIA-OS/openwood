"""Test final final — Angle3Pt con cosmetic vertex usando convención Y-DOWN.

Hallazgos:
  - `makeCosmeticVertex` toma input Y-DOWN: input (X, Y) → paper (X, -Y).
  - X 1:1, no se aplica scale.
  - `page.addView(dim)` necesario para que References2D resuelva valores.
  - `Type="Angle3Pt"` con `[A, B, C]` mide ángulo en apex B entre BA y BC.

Para A en paper (B.x, B.y + edge_len) — verticalmente arriba de B:
  Input = (B.x, -(B.y + edge_len), 0)

Esperamos: angle = 5° (el del JSON).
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
print(" TEST ANGLE DIM FASE 5 — cosmetic Y-DOWN + page.addView")
print("=" * 72)

doc = FreeCAD.newDocument("TestAngleDim5")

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

# Datos derivados de runs previos:
# - Vertex1 = (111.50, -20.00) paper Y-UP = B (apex)
# - Vertex2 = (115.00,  20.00) paper Y-UP = C
B_paper = FreeCAD.Vector(111.5, -20.0, 0)
B_idx = 1
C_idx = 2

# Edge length de la arista tilted derecha (paper)
edge_len_paper = math.sqrt((115 - 111.5)**2 + (20 - (-20))**2)
print(f"  edge_len_paper = {edge_len_paper:.3f}")

# Posición deseada de A en paper: directamente sobre B
A_paper_desired = FreeCAD.Vector(B_paper.x, B_paper.y + edge_len_paper, 0)
print(f"  A paper deseado: ({A_paper_desired.x:.2f}, {A_paper_desired.y:.2f})")

# Convención Y-DOWN para makeCosmeticVertex: input.Y = -paper.Y
A_input = FreeCAD.Vector(A_paper_desired.x, -A_paper_desired.y, 0)
print(f"  A input para makeCosmeticVertex: "
      f"({A_input.x:.2f}, {A_input.y:.2f})")

tag = view.makeCosmeticVertex(A_input)
doc.recompute()
_process_events()

# Verificar dónde aterrizó
vis = view.getVisibleVertexes()
A_actual_paper = vis[-1]  # último = el cosmetic recién añadido
print(f"  A aterrizó en paper: ({A_actual_paper.x:.2f}, "
      f"{A_actual_paper.y:.2f})")

# Crear el dim Angle3Pt
print("\n  Crear DrawViewDimension Type=Angle3Pt:")
print(f"    A = Vertex4 (cosmetic, esperamos arriba de B)")
print(f"    B = Vertex{B_idx} (apex, corner inferior-derecho)")
print(f"    C = Vertex{C_idx} (top tilted edge)")

dim = doc.addObject("TechDraw::DrawViewDimension", "Dim_Angle3Pt_5deg")
dim.Type = "Angle3Pt"
dim.References2D = [
    (view, "Vertex4"),
    (view, f"Vertex{B_idx}"),
    (view, f"Vertex{C_idx}"),
]
dim.X, dim.Y = -50, 30
page.addView(dim)
doc.recompute()
_process_events()
time.sleep(0.3)
_process_events()

try:
    rv = float(dim.getRawValue())
    txt = dim.getText()
    print(f"\n  getRawValue() = {rv:.3f}")
    print(f"  getText()     = {txt!r}")
    if abs(rv - 5.0) < 0.5:
        print(f"\n  ✓✓✓ ¡VICTORIA! Mide ≈5° (esperado del JSON).")
    elif abs(rv - 175.0) < 1.0:
        print(f"\n  Mide 175° (suplementario) — A está abajo de B, no arriba.")
    elif abs(rv - 95.0) < 1.0:
        print(f"\n  Mide 95° — A está horizontal respecto a B.")
    else:
        print(f"\n  Mide algo distinto, hay que diagnosticar más.")
except Exception as e:
    print(f"\n  Error reading: {e}")

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — abre la Page; el arco entre la cosmetic vertical y la")
print(" arista tilted derecha debería marcar 5° (cuna estrecha cerca del corner).")
print("=" * 72)
