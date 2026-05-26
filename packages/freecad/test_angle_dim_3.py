"""Test mínimo: ¿`page.addView(dim)` es necesario para que `Type="Angle"`
mida algo?

Hipótesis: en el test_angle_dim_2.py todas las dims dieron nan porque
no las añadí a la página. El hole dim requirió page.addView para renderizar
— quizá también lo necesite para que las references se resuelvan internamente.

Setup: construye la pata vía pipeline real, crea UN dim Type="Angle" entre
las dos aristas adyacentes del corner derecho inferior (Edge0 horizontal +
Edge1 tilted), lo añade a la página, recompute, lee getRawValue.

Esperado: 95° (interior del paralelogramo) o 85° (exterior). NO 5° con este
setup; eso necesita cosmetic vertex.

Si esto mide bien, sabemos que el problema era page.addView. Si sigue
dando nan, hay algo más profundo.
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
print(" TEST ANGLE DIM FASE 3 — ¿page.addView hace que funcione?")
print("=" * 72)

doc = FreeCAD.newDocument("TestAngleDim3")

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

# ── Test 1: Type="Angle" Edge0 + Edge1 (corner inferior-derecho), CON page.addView ─

print("\n" + "─" * 72)
print(" Test 1: Type=Angle, Edge0+Edge1, CON page.addView(dim)")
print("─" * 72)
dim1 = doc.addObject("TechDraw::DrawViewDimension", "Dim_Angle_pageAdd")
dim1.Type = "Angle"
dim1.References2D = [(view, "Edge0"), (view, "Edge1")]
dim1.X, dim1.Y = 20.0, 30.0  # posición visible
page.addView(dim1)
doc.recompute()
_process_events()
time.sleep(0.3)
_process_events()
try:
    rv = float(dim1.getRawValue())
    txt = dim1.getText()
    print(f"  Edge0+Edge1 con page.addView: raw={rv:.3f}  text={txt!r}")
except Exception as e:
    print(f"  Edge0+Edge1 con page.addView: error: {e}")

# ── Test 2: Type="Angle" Edge0 + Edge1, SIN page.addView (control) ─

print("\n" + "─" * 72)
print(" Test 2: Type=Angle, Edge0+Edge1, SIN page.addView (control)")
print("─" * 72)
dim2 = doc.addObject("TechDraw::DrawViewDimension", "Dim_Angle_noPage")
dim2.Type = "Angle"
dim2.References2D = [(view, "Edge0"), (view, "Edge1")]
dim2.X, dim2.Y = -20.0, 30.0
doc.recompute()
_process_events()
time.sleep(0.3)
_process_events()
try:
    rv = float(dim2.getRawValue())
    txt = dim2.getText()
    print(f"  Edge0+Edge1 sin page.addView: raw={rv:.3f}  text={txt!r}")
except Exception as e:
    print(f"  Edge0+Edge1 sin page.addView: error: {e}")

# ── Test 3: Type="Angle3Pt" con tres visible vertices (sin cosmetic) ─

print("\n" + "─" * 72)
print(" Test 3: Type=Angle3Pt con tres visible vertices reales")
print(" Vertex0=(-115,-20)  Vertex1=(111.5,-20)  Vertex2=(115,20)")
print(" Ángulo en Vertex1 entre las direcciones a V0 (horiz izquierda)")
print(" y V2 (tilted up-right) → debería medir 95° o 85°")
print("─" * 72)
dim3 = doc.addObject("TechDraw::DrawViewDimension", "Dim_Angle3Pt_real")
dim3.Type = "Angle3Pt"
dim3.References2D = [
    (view, "Vertex0"),   # A: hacia la izquierda en horizontal
    (view, "Vertex1"),   # B: el apex (corner inferior-derecho)
    (view, "Vertex2"),   # C: arriba-derecha (top del tilted edge)
]
dim3.X, dim3.Y = 0.0, -30.0
page.addView(dim3)
doc.recompute()
_process_events()
time.sleep(0.3)
_process_events()
try:
    rv = float(dim3.getRawValue())
    txt = dim3.getText()
    print(f"  Angle3Pt V0-V1-V2 con page.addView: raw={rv:.3f}  text={txt!r}")
except Exception as e:
    print(f"  Angle3Pt V0-V1-V2: error: {e}")

# ── Diagnóstico extra: ¿hay propiedad Status o Error en el dim? ─

print("\n" + "─" * 72)
print(" Diagnóstico extra: dir(dim) filtrado por status/error/valid")
print("─" * 72)
for d in (dim1, dim3):
    print(f"\n  {d.Name}:")
    for name in dir(d):
        if name.startswith("_"):
            continue
        if any(k in name.lower() for k in ("status", "error", "valid", "state", "isnan")):
            try:
                val = getattr(d, name)
                if callable(val):
                    print(f"    {name}() — callable")
                else:
                    print(f"    {name} = {val!r}")
            except Exception as e:
                print(f"    {name} → error: {e}")

doc.recompute()
_process_events()

print("\n" + "=" * 72)
print(" CIERRE — abre la Page y dime:")
print(" - ¿Qué dim aparece visualmente?")
print(" - ¿Los raw del Test 1 y Test 3 son ≈85° o ≈95° (esperado), o nan?")
print("=" * 72)
