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

# Elegir el .FCStd de una pieza ya generada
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
        print(f"Generando plano de: {source.Label}")
        result = add_drawing_page(doc, source)
        doc.recompute()
        print(f"Pagina creada: {result['page'].Name}")
        print("Haz doble clic en la Page en el arbol para ver el plano")
