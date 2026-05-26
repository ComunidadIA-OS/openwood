import sys
import os
sys.path.insert(0, r"C:\Users\Oscar\Desktop\OpenWood")

import FreeCAD
import FreeCADGui
try:
    from PySide2.QtWidgets import QFileDialog
except ImportError:
    from PySide6.QtWidgets import QFileDialog
from freecad_generator.generators.piece_generator import save_piece
from freecad_generator.generators.assembly_generator import create_assembly
from freecad_generator.utils.json_validator import load_json

# Dialogo para elegir el JSON
mw = FreeCADGui.getMainWindow()
json_path, _ = QFileDialog.getOpenFileName(
    mw,
    "Selecciona el JSON del mueble",
    r"C:\Users\Oscar\Desktop\OpenWood\test_data",
    "JSON files (*.json)"
)

if not json_path:
    print("Cancelado — no se selecciono ningun archivo")
else:
    data = load_json(json_path)

    furniture_id = data["furniture_id"]
    output_dir = os.path.join(r"C:\Users\Oscar\Desktop\OpenWood\output", furniture_id)

    print(f"Mueble: {data['furniture_name']}")
    print(f"Carpeta de salida: {output_dir}")
    print("-" * 40)

    for piece in data["pieces"]:
        save_piece(piece, output_dir)

    print("-" * 40)
    print(f"Generadas {len(data['pieces'])} piezas. Creando ensamblaje...")
    print("-" * 40)
    create_assembly(data, output_dir)
    print("-" * 40)
    print(f"Listo. Carpeta: {output_dir}")
