"""Utilidades de exportación de planos TechDraw a PDF.

Estrategia de exportación:
  - export_page_pdf(page, path)          → PDF de UNA página  (siempre fiable)
  - merge_pdfs(pdf_paths, output_path)   → fusiona PDFs individuales en uno
                                           (requiere pypdf; degrada sin error si
                                           no está disponible)

`TechDrawGui.export([p1, p2, …])` con páginas de documentos distintos solo
exporta la primera en FreeCAD 1.1, por eso el PDF combinado se construye
fusionando PDFs individuales en lugar de llamar a export() una sola vez.
"""
import os
import time
import FreeCADGui
import TechDrawGui

try:
    from PySide2 import QtWidgets
except ImportError:
    from PySide6 import QtWidgets


# ── helpers internos ──────────────────────────────────────────────────────────

def _settle(seconds=1.0):
    """Pausa procesando eventos para dar tiempo al HLR asíncrono y al render."""
    app = QtWidgets.QApplication.instance()
    steps = max(1, int(seconds / 0.05))
    for _ in range(steps):
        if app:
            app.processEvents()
        time.sleep(0.05)


def _activate_page(page):
    """Equivalente a doble-clic en el árbol: inicializa la escena de la página
    antes de exportar (sin esto el marco/las vistas pueden salir desplazadas)."""
    try:
        gui_doc = FreeCADGui.getDocument(page.Document.Name)
        view_provider = gui_doc.getObject(page.Name)
        if hasattr(view_provider, "doubleClicked"):
            view_provider.doubleClicked()
    except Exception as e:
        print(f"  aviso: no se pudo activar la página antes del export: {e}")


def _get_pdf_merger():
    """Devuelve (PdfWriter, PdfReader) de pypdf/PyPDF2, o (None, None).

    pypdf debe estar en sys.path antes de llamar a esta función.
    generate_drawings.py añade PROJECT_ROOT/lib/ al path al arrancar.
    """
    try:
        from pypdf import PdfWriter, PdfReader
        return PdfWriter, PdfReader
    except ImportError:
        pass
    try:
        from PyPDF2 import PdfWriter, PdfReader
        return PdfWriter, PdfReader
    except ImportError:
        pass
    return None, None


# ── API pública ───────────────────────────────────────────────────────────────

def export_page_pdf(page, pdf_path):
    """Exporta UNA página TechDraw a PDF. Requiere FreeCAD con GUI.

    Es la función base, siempre fiable. Se usa tanto para PDFs individuales
    como paso previo a la fusión del PDF combinado.
    """
    page.Document.recompute()
    _settle(0.6)

    _activate_page(page)
    _settle(0.6)

    try:
        TechDrawGui.export([page], pdf_path)
    except (AttributeError, TypeError):
        TechDrawGui.exportPageAsPdf(page, pdf_path)
    print(f"  PDF: {pdf_path}")


def merge_pdfs(pdf_paths, output_path):
    """Fusiona una lista de PDFs de una página en un único PDF multipágina.

    Requiere `pypdf` (o `PyPDF2`). Si ninguno está disponible lanza ImportError
    con un mensaje claro; el llamador puede capturarlo para degradar sin error.

    Devuelve output_path si tiene éxito.
    """
    PdfWriter, PdfReader = _get_pdf_merger()
    if PdfWriter is None:
        raise ImportError(
            "Para el PDF combinado se necesita pypdf. Instálalo en el Python de "
            "FreeCAD:\n  pip install pypdf\nO instálalo manualmente en:\n  "
            r"C:\Program Files\FreeCAD 1.1\bin\Lib\site-packages"
        )

    writer = PdfWriter()
    for path in pdf_paths:
        reader = PdfReader(path)
        for page in reader.pages:
            writer.add_page(page)

    with open(output_path, "wb") as f:
        writer.write(f)

    print(f"  PDF combinado ({len(pdf_paths)} hojas): {output_path}")
    return output_path
