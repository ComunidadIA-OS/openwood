"""Pipeline de GLBs de OpenWood.

Se ejecuta dentro de FreeCAD (lanzado por generar_glbs.bat):
lee un JSON de mueble (variable de entorno OPENWOOD_JSON), genera la
geometría 3D de cada pieza y exporta un .glb monolítico por pieza para
el visor 3D del frontend (Babylon).

A diferencia de `generate_drawings.py`:
  - NO genera planos (TechDraw).
  - NO exporta PDFs.
  - NO guarda los .FCStd (a menos que `SAVE_FCSTD=True`).
  - Cierra cada documento tras exportar su GLB para iteración rápida.

Este pipeline está pensado para la fase de revisión previa: el usuario
ve el JSON + GLBs en el frontend, itera dimensiones, regenera GLBs.
Cuando está conforme, lanza el pipeline de planos por separado.
"""
import sys
import os
import traceback

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, PROJECT_ROOT)

# pygltflib (fallback si FreeCAD no exporta .glb directo) está en lib/.
_LIB_DIR = os.path.join(PROJECT_ROOT, "lib")
if _LIB_DIR not in sys.path:
    sys.path.insert(0, _LIB_DIR)

import FreeCAD
import FreeCADGui

try:
    from PySide2 import QtCore
except ImportError:
    from PySide6 import QtCore

# ── Opciones ──────────────────────────────────────────────────────────────────
SAVE_FCSTD = False   # True: guarda también <piece_id>.FCStd (debug); False: solo .glb
CLOSE_DOCS = True    # True: cierra cada doc tras exportar (iteración rápida);
                     # False: deja los docs abiertos para inspección manual.
# ─────────────────────────────────────────────────────────────────────────────


def run():
    from freecad_generator.utils.json_validator import validate, load_json
    from freecad_generator.utils.normalize_orientation import normalize_furniture
    from freecad_generator.generators.piece_generator import generate_piece
    from freecad_generator.utils.glb_exporter import export_piece_glb

    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path:
        raise RuntimeError("No se indicó ningún JSON (variable OPENWOOD_JSON vacía).")
    if not os.path.isfile(json_path):
        raise RuntimeError(f"No existe el archivo JSON: {json_path}")

    data = load_json(json_path)

    # Normaliza la orientación a length ≥ height ≥ width (idempotente). Mismo
    # paso que en el pipeline de planos para que el .glb y el plano coincidan.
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

    ok = 0
    failed = []

    for idx, piece in enumerate(pieces, start=1):
        piece_id = piece["piece_id"]
        print(f"[{idx}/{total}] {piece['name']} ({piece_id})")

        doc = FreeCAD.newDocument(piece_id)
        try:
            obj = generate_piece(doc, piece)

            glb_path = os.path.join(output_dir, f"{piece_id}.glb")
            export_piece_glb(obj, glb_path)
            ok += 1

            if SAVE_FCSTD:
                fcstd_path = os.path.join(output_dir, f"{piece_id}.FCStd")
                doc.saveAs(fcstd_path)
        except Exception as e:
            print(f"  ERROR exportando {piece_id}: {e}")
            traceback.print_exc()
            failed.append(piece_id)
        finally:
            if CLOSE_DOCS:
                try:
                    FreeCAD.closeDocument(doc.Name)
                except Exception:
                    pass

    print("-" * 55)
    print(f"OK — {ok}/{total} GLBs generados")
    if failed:
        print(f"Fallos: {failed}")
    print(f"Salida: {output_dir}")
    print("=" * 55)


def main():
    try:
        run()
        print("Generación de GLBs completada.")
    except Exception:
        print("ERROR en la generación de GLBs:")
        traceback.print_exc()
        print("FreeCAD se deja abierto para que puedas ver el error.")


# Mismo patrón que generate_drawings.py: lanza el trabajo después de que
# arranque el bucle de eventos de FreeCAD.
QtCore.QTimer.singleShot(1500, main)
