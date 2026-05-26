import sys
sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
from freecad_generator.generators.cylinder_generator import generate_cylinder

doc = FreeCAD.newDocument("TestCylinder")

piece = {
    "piece_id": "travesano",
    "name": "Travesano Central",
    "shape": "cylinder",
    "dimensions": {"radius": 15, "height": 240},
    "features": [],
}

obj = generate_cylinder(doc, piece)
doc.recompute()

FreeCADGui.activeDocument().activeView().viewIsometric()
FreeCADGui.activeDocument().activeView().fitAll()

bb = obj.Shape.BoundBox
print(f"Pieza generada: {obj.Label}")
print(f"Radio: {bb.XLength / 2:.1f} mm  Altura: {bb.ZLength:.1f} mm")
print("cylinder_generator OK")
