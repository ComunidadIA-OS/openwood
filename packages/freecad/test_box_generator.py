import sys
import os

sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
from freecad_generator.generators.box_generator import generate_box

doc = FreeCAD.newDocument("TestBox")

piece = {
    "piece_id": "tablero_superior",
    "name": "Tablero Superior",
    "shape": "box",
    "dimensions": {"length": 1030, "width": 290, "height": 40},
    "features": [],
}

obj = generate_box(doc, piece)
doc.recompute()

FreeCADGui.activeDocument().activeView().viewIsometric()
FreeCADGui.activeDocument().activeView().fitAll()

print(f"Pieza generada: {obj.Label}")
print(f"Dimensiones: {obj.Shape.BoundBox.XLength:.1f} x {obj.Shape.BoundBox.YLength:.1f} x {obj.Shape.BoundBox.ZLength:.1f} mm")
print("box_generator OK")
