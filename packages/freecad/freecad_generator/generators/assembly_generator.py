import os
import FreeCAD


def _resolve_doc(fcstd_path):
    """Devuelve el documento ya abierto que corresponde a fcstd_path, o lo abre."""
    target = os.path.abspath(fcstd_path)
    for d in FreeCAD.listDocuments().values():
        if d.FileName and os.path.abspath(d.FileName) == target:
            return d
    return FreeCAD.openDocument(fcstd_path)


def create_assembly(data, output_dir):
    """
    Crea un documento de ensamblaje compatible con el workbench Assembly de FreeCAD 1.1.
    Replica Assembly_CreateAssembly + Assembly_InsertLink.

    Los documentos de las piezas se dejan ABIERTOS: los App::Link apuntan a objetos
    que viven en esos documentos y se romperian si se cerrasen en esta sesion.
    """
    furniture_id = data["furniture_id"]

    # 1. Crear documento y objeto Assembly
    doc = FreeCAD.newDocument(furniture_id + "-assembly")
    assembly = doc.addObject("Assembly::AssemblyObject", "Assembly")
    assembly.Type = "Assembly"
    assembly.newObject("Assembly::JointGroup", "Joints")

    # 2. Guardar ANTES de insertar componentes externos (requisito del workbench)
    assembly_path = os.path.join(output_dir, f"{furniture_id}-assembly.FCStd")
    doc.saveAs(assembly_path)

    # 3. Por cada pieza: abrir su FCStd (o reutilizar el ya abierto) y crear los links
    for piece in data["pieces"]:
        piece_id   = piece["piece_id"]
        quantity   = piece["quantity"]
        piece_name = piece["name"]
        safe_id    = piece_id.replace("-", "_")

        fcstd_path = os.path.join(output_dir, f"{piece_id}.FCStd")
        piece_doc = _resolve_doc(fcstd_path)

        piece_obj = piece_doc.getObject(safe_id)
        if piece_obj is None:
            piece_obj = next(
                (o for o in piece_doc.Objects if hasattr(o, "Shape")), None
            )

        for i in range(quantity):
            label = f"{piece_name} {str(i + 1).zfill(3)}" if quantity > 1 else piece_name

            # Replica exacta de onItemClicked en CommandInsertLink.py
            link = assembly.newObject("App::Link", piece_name)
            link.LinkedObject = piece_obj
            link.Label = label
            link.recompute()

        print(f"  {piece_name} x{quantity}")

    # 4. Guardar el ensamblaje con los links ya creados
    doc.recompute()
    doc.save()
    print(f"Ensamblaje guardado: {assembly_path}")
    print("(Los archivos de piezas quedan abiertos — necesarios para los links)")

    return assembly_path
