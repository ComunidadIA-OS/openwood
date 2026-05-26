"""Test mínimo: ¿qué frame de coords usa `view.makeCosmeticVertex`?

En test_angle_dim_4 el cosmetic A se pasó como world (223, 40.3) esperando
que aterrizara en paper (111.5, 20.15) — arriba de B. Pero la dim midió
175° = 180° - 5°, lo cual implica que A está casi opuesto a C respecto a B,
no arriba.

Este macro crea TRES cosmetic vertices en coords muy distintas y luego
imprime `view.getVisibleVertexes()` para ver dónde aterrizó cada uno en
paper. Eso resuelve la convención de una vez.

Setup: la pata real (paper coords del view a scale 0.5, piece de
(-115,-20) a (115,20) en paper).

Cosmetic vertices a probar:
  A1 = Vector(0, 100, 0)        → si paper, arriba; si world, mucho arriba
  A2 = Vector(0, 50, 0)         → similar
  A3 = Vector(100, 0, 0)        → derecha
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
print(" TEST FRAME DE COSMETIC VERTEX")
print("=" * 72)

doc = FreeCAD.newDocument("TestCosmVertFrame")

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

print(f"\n  Paper visible vertexes ANTES de cosmetic:")
for i, p in enumerate(view.getVisibleVertexes()):
    print(f"    [{i}] ({p.x:7.2f}, {p.y:7.2f}, {p.z:7.2f})")

# Probar TRES cosmetic vertices con coords muy distintas
test_inputs = [
    ("A1 (0, 100, 0)",     FreeCAD.Vector(0,    100, 0)),
    ("A2 (50, 50, 0)",     FreeCAD.Vector(50,    50, 0)),
    ("A3 (100, 0, 0)",     FreeCAD.Vector(100,    0, 0)),
]

for label, vec in test_inputs:
    tag = view.makeCosmeticVertex(vec)
    print(f"\n  Cosmetic creado: {label}  tag={tag[:8]}...")

doc.recompute()
_process_events()

print(f"\n  Paper visible vertexes DESPUÉS de los 3 cosmetic:")
for i, p in enumerate(view.getVisibleVertexes()):
    print(f"    [{i}] ({p.x:7.2f}, {p.y:7.2f}, {p.z:7.2f})")

print(f"\n  CosmeticVertexes count: {len(view.CosmeticVertexes)}")

# También inspeccionar el primer CosmeticVertex object por sus atributos
if len(view.CosmeticVertexes) > 0:
    cv = view.CosmeticVertexes[0]
    print(f"\n  Primer CosmeticVertex - dir() público:")
    for name in sorted(dir(cv)):
        if name.startswith("_"):
            continue
        try:
            val = getattr(cv, name)
            if callable(val):
                continue
            print(f"    {name} = {val!r}")
        except Exception:
            pass

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — mira dónde aterrizaron A1, A2, A3 en paper.")
print(" Recuerda: la pieza paper va de (-115,-20) a (115,20).")
print(" Si A1 (input 0,100) aterriza en (0, 100) paper → input ES paper.")
print(" Si A1 aterriza en (0, 50) paper → input es world y se aplicó scale.")
print(" Si A1 aterriza en (0, -50) o similar → hay Y-invert + scale.")
print("=" * 72)
