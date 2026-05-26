"""Rellena el cajetín de la plantilla ISO5457 minimal (A4 landscape).

Campos editables que expone la plantilla (`freecad:editable` en el SVG):

    legal_owner_1 … legal_owner_4   bloque superior-derecho (organización)
    title                           título del plano
    creator                         autor
    approval_person                 aprobador
    document_type                   tipo de documento
    part_material                   material
    general_tolerances              tolerancias generales
    scale                           escala
    drawing_number                  número de plano
    revision_index                  índice de revisión
    date_of_issue                   fecha
    sheet_number                    "n / N"
    language_code                   cantidad de piezas ("Qty: N")

Se ajustan vía `template.EditableTexts` (dict str → str). Solo se escriben
claves que existen en la plantilla; el resto se ignora silenciosamente.
"""
from datetime import date


def _fmt_scale(scale):
    """0.1 → '1 : 10' ; 2.0 → '2 : 1'."""
    if not scale or scale <= 0:
        return ""
    if scale >= 1.0:
        return f"{round(scale)} : 1"
    return f"1 : {round(1 / scale)}"


def fill_title_block(page, piece, furniture_data,
                     sheet_num, total_sheets, ortho_scale):
    """Vuelca los datos de la pieza y del mueble al cajetín del plano.

    page              objeto TechDraw::DrawPage
    piece             dict de la pieza (con piece_id, name, material, …)
    furniture_data    dict completo del JSON del mueble (furniture_name, …)
    sheet_num         número de hoja (1-based)
    total_sheets      total de hojas del PDF combinado
    ortho_scale       escala usada en el grupo ortogonal (para el cajetín)
    """
    template = page.Template
    if template is None:
        print("  aviso: la página no tiene plantilla, no se rellena el cajetín")
        return

    # EditableTexts es un dict str→str. Lo copiamos, lo actualizamos y lo asignamos
    # de vuelta (asignar in-place no siempre dispara el recompute en TechDraw).
    current = dict(template.EditableTexts) if template.EditableTexts else {}

    title = piece.get("name") or piece.get("piece_id", "")
    piece_id = piece.get("piece_id", "")
    furniture_name = furniture_data.get("furniture_name", "")
    material = piece.get("material") or "Madera"
    quantity = piece.get("quantity", 1)

    desired = {
        "title":              title,
        "creator":            "OpenWood",
        "approval_person":    "",
        "document_type":      furniture_name or "Plano de pieza",
        "drawing_number":     piece_id,
        "revision_index":     "01",
        "date_of_issue":      date.today().isoformat(),   # YYYY-MM-DD
        "sheet_number":       f"{sheet_num} / {total_sheets}",
        "language_code":      str(quantity),
        "scale":              _fmt_scale(ortho_scale),
        "part_material":      material,
        "general_tolerances": "ISO 2768-m",
        "legal_owner_1":      "OpenWood",
        "legal_owner_2":      furniture_name,
        "legal_owner_3":      "",
        "legal_owner_4":      "",
    }

    # Solo escribimos campos que existen realmente en la plantilla
    new_texts = dict(current)
    set_keys, missing = [], []
    for key, value in desired.items():
        if key in current:
            new_texts[key] = str(value)
            set_keys.append(key)
        else:
            missing.append(key)

    template.EditableTexts = new_texts
    template.touch()
    page.touch()

    print(f"  cajetín: {len(set_keys)} campos rellenados")
    if missing:
        # Solo informativo: si cambia la plantilla algunos campos no existirán
        print(f"  cajetín: campos no presentes en la plantilla: {missing}")
