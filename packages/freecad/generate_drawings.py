"""Pipeline de planos de OpenWood.

Se ejecuta dentro de FreeCAD (lanzado por generar_planos.bat):
lee un JSON de mueble (variable de entorno OPENWOOD_JSON), genera cada pieza,
le monta el plano con su cajetín y exporta los PDFs según los flags de abajo.
"""
import sys
import os
import traceback

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, PROJECT_ROOT)

# pypdf está instalado en la carpeta lib/ del proyecto.
# FreeCAD no la carga automáticamente, así que la añadimos aquí.
_LIB_DIR = os.path.join(PROJECT_ROOT, "lib")
if _LIB_DIR not in sys.path:
    sys.path.insert(0, _LIB_DIR)

import FreeCAD
import FreeCADGui

try:
    from PySide2 import QtCore
except ImportError:
    from PySide6 import QtCore

# ── Opciones de exportación ───────────────────────────────────────────────────
EXPORT_INDIVIDUAL_PDFS = True    # un PDF por pieza  (<piece_id>.pdf)
EXPORT_COMBINED_PDF    = True    # un PDF con todas las piezas (<furniture_id>.pdf)
# ─────────────────────────────────────────────────────────────────────────────


def run():
    from freecad_generator.utils.json_validator import validate, load_json
    from freecad_generator.utils.normalize_orientation import normalize_furniture
    from freecad_generator.generators.piece_generator import generate_piece
    from freecad_generator.drawings.drawing_generator import generate_drawing
    from freecad_generator.utils.exporter import export_page_pdf, merge_pdfs

    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path:
        raise RuntimeError("No se indicó ningún JSON (variable OPENWOOD_JSON vacía).")
    if not os.path.isfile(json_path):
        raise RuntimeError(f"No existe el archivo JSON: {json_path}")

    data = load_json(json_path)

    # Normaliza la orientación a length ≥ height ≥ width (idempotente — si el
    # JSON ya está canónico no hace nada). Permite que JSONs viejos sin
    # normalizar también produzcan planos consistentes.
    data = normalize_furniture(data)

    validate(data)

    furniture_id = data["furniture_id"]
    output_dir = os.path.join(PROJECT_ROOT, "output", furniture_id)
    os.makedirs(output_dir, exist_ok=True)

    pieces = data["pieces"]
    total  = len(pieces)

    print("=" * 55)
    print(f"Mueble: {data['furniture_name']}")
    print(f"Piezas: {total}")
    print(f"Salida: {output_dir}")
    print("=" * 55)

    individual_pdfs = []   # rutas de PDFs individuales (para la fusión)

    for idx, piece in enumerate(pieces, start=1):
        piece_id = piece["piece_id"]
        print(f"[{idx}/{total}] {piece['name']} ({piece_id})")

        doc = FreeCAD.newDocument(piece_id)
        obj  = generate_piece(doc, piece)
        page = generate_drawing(
            doc, obj, piece,
            furniture_data=data,
            sheet_num=idx,
            total_sheets=total,
        )

        # Guardar el modelo 3D + plano en FCStd
        fcstd_path = os.path.join(output_dir, f"{piece_id}.FCStd")
        doc.saveAs(fcstd_path)

        # Siempre exportamos el PDF individual (como mínimo como paso intermedio
        # para la fusión; si EXPORT_INDIVIDUAL_PDFS=False lo borramos después)
        pdf_path = os.path.join(output_dir, f"{piece_id}.pdf")
        export_page_pdf(page, pdf_path)
        individual_pdfs.append(pdf_path)

        # El documento se deja abierto para poder revisarlo en FreeCAD.

    print("-" * 55)

    # ── PDF combinado ─────────────────────────────────────────────────────────
    combined_pdf = os.path.join(output_dir, f"{furniture_id}.pdf")
    if EXPORT_COMBINED_PDF:
        try:
            merge_pdfs(individual_pdfs, combined_pdf)
        except Exception as e:
            import traceback as _tb
            print(f"  AVISO: no se pudo generar el PDF combinado: {e}")
            _tb.print_exc()
            combined_pdf = None

    # ── Limpieza de PDFs individuales si no se pidieron ───────────────────────
    if not EXPORT_INDIVIDUAL_PDFS:
        for path in individual_pdfs:
            try:
                os.remove(path)
            except OSError:
                pass

    # ── Resumen ───────────────────────────────────────────────────────────────
    print("=" * 55)
    print(f"OK — {total} piezas generadas")
    if EXPORT_INDIVIDUAL_PDFS:
        print(f"PDFs individuales en: {output_dir}")
    if EXPORT_COMBINED_PDF and combined_pdf:
        print(f"PDF combinado: {os.path.basename(combined_pdf)}")
    print(output_dir)
    print("=" * 55)


def main():
    try:
        run()
        print("Generación completada. FreeCAD se deja abierto para revisar los planos.")
    except Exception:
        print("ERROR en la generación de planos:")
        traceback.print_exc()
        print("FreeCAD se deja abierto para que puedas ver el error.")


# El trabajo se lanza cuando el bucle de eventos de FreeCAD ya está en marcha,
# para que el HLR asíncrono de TechDraw funcione correctamente.
QtCore.QTimer.singleShot(1500, main)
