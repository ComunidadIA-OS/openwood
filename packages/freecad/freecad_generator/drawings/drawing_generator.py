from freecad_generator.drawings.views import add_drawing_page
from freecad_generator.drawings.dimensions import add_dimensions
from freecad_generator.drawings.feature_annotations import add_feature_annotations
from freecad_generator.drawings.title_block import fill_title_block


def generate_drawing(doc, source_obj, piece,
                     furniture_data=None, sheet_num=1, total_sheets=1):
    """Monta el plano completo de una pieza: vistas ortográficas + isométrica
    + cotas generales + anotaciones de features + cajetín.

    furniture_data, sheet_num y total_sheets son opcionales para mantener
    compatibilidad con los macros de test antiguos.

    Devuelve el objeto Page.
    """
    result = add_drawing_page(doc, source_obj)
    add_dimensions(doc, result["page"], result["proj"], source_obj, piece)
    add_feature_annotations(
        doc, result["page"], result["proj"], source_obj, piece,
        result["ortho_scale"],
    )

    if furniture_data is not None:
        fill_title_block(
            result["page"],
            piece, furniture_data,
            sheet_num=sheet_num,
            total_sheets=total_sheets,
            ortho_scale=result["ortho_scale"],
        )

    doc.recompute()
    return result["page"]
