import sys
import os
sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
try:
    from PySide2.QtWidgets import QFileDialog
except ImportError:
    from PySide6.QtWidgets import QFileDialog
from freecad_generator.drawings.views import add_drawing_page
from freecad_generator.drawings.dimensions import add_dimensions


def infer_shape(shape):
    """Deduce el tipo de pieza a partir de la geometría (para el test)."""
    for f in shape.Faces:
        if type(f.Surface).__name__ == "Cylinder":
            return "cylinder"
    return "box"


mw = FreeCADGui.getMainWindow()
path, _ = QFileDialog.getOpenFileName(
    mw,
    "Selecciona un .FCStd de pieza",
    r"C:\Users\Oscar\Desktop\OpenWood\output",
    "FreeCAD (*.FCStd)",
)

if not path:
    print("Cancelado — no se selecciono ningun archivo")
else:
    doc = FreeCAD.openDocument(path)
    source = next((o for o in doc.Objects if o.isDerivedFrom("Part::Feature")), None)

    if source is None:
        print("No se encontro un solido (Part::Feature) en el documento")
    else:
        shape_type = infer_shape(source.Shape)
        piece = {"shape": shape_type}
        print(f"Generando plano de: {source.Label} ({shape_type})")

        result = add_drawing_page(doc, source)
        add_dimensions(doc, result["page"], result["proj"], source, piece)
        doc.recompute()

        print(f"Pagina creada: {result['page'].Name}")
        print("Haz doble clic en la Page en el arbol para ver el plano con cotas")
