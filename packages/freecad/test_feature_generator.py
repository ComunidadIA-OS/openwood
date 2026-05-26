import sys
sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
import Part
from freecad_generator.generators.feature_generator import apply_features

doc = FreeCAD.newDocument("TestFeatures")

piece = {
    "piece_id": "tablero_superior",
    "name": "Tablero Superior",
    "features": [
        {
            "type": "fillet",
            "edges": "long_edges",
            "radius": 12
        },
        {
            "type": "hole",
            "subtype": "blind",
            "face": "bottom",
            "diameter": 8,
            "depth": 30,
            "positions": [
                {"x": 100, "z": 80},
                {"x": 930, "z": 80},
                {"x": 100, "z": 210},
                {"x": 930, "z": 210},
            ]
        }
    ]
}

base_shape = Part.makeBox(1030, 290, 40)
print("Aplicando features al tablero superior...")
final_shape = apply_features(base_shape, piece["features"])

obj = doc.addObject("Part::Feature", piece["piece_id"])
obj.Shape = final_shape
obj.Label = piece["name"]

doc.recompute()
FreeCADGui.activeDocument().activeView().viewIsometric()
FreeCADGui.activeDocument().activeView().fitAll()

print(f"Sólido generado: {final_shape.isValid()}")
print("feature_generator OK")
