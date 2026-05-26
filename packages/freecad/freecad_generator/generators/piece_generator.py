import os
import FreeCAD
from freecad_generator.generators.box_generator import generate_box
from freecad_generator.generators.cylinder_generator import generate_cylinder
from freecad_generator.generators.feature_generator import apply_features


def generate_piece(doc, piece):
    """Genera la pieza en el documento dado y devuelve el objeto."""
    shape_type = piece["shape"]

    print(f"  Generando: {piece['name']} ({shape_type})")

    if shape_type == "box":
        obj = generate_box(doc, piece)
    elif shape_type == "cylinder":
        obj = generate_cylinder(doc, piece)
    else:
        raise ValueError(f"Shape no soportada: '{shape_type}'")

    if piece.get("features"):
        final_shape = apply_features(obj.Shape, piece["features"])
        obj.Shape = final_shape

    doc.recompute()
    return obj


def save_piece(piece, output_dir):
    """Crea un documento nuevo, genera la pieza, lo guarda como .FCStd y lo deja abierto."""
    os.makedirs(output_dir, exist_ok=True)

    doc = FreeCAD.newDocument(piece["piece_id"])
    generate_piece(doc, piece)

    fcstd_path = os.path.join(output_dir, f"{piece['piece_id']}.FCStd")
    doc.saveAs(fcstd_path)
    print(f"  Guardado: {fcstd_path}")

    return fcstd_path
