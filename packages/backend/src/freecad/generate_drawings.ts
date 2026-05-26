import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "../db/client.js";

const DEFAULT_FREECAD = "C:\\Program Files\\FreeCAD 1.1\\bin\\freecad.exe";
export const FREECAD_EXE = process.env.FREECAD_EXE || DEFAULT_FREECAD;

// Version headless (sin GUI) — sirve para los GLBs porque no usan modulos Gui.
// Para planos seguimos usando la GUI porque TechDrawGui.exportPageAsPdf solo
// existe alli.
export const FREECAD_CMD_EXE =
  process.env.FREECAD_CMD_EXE ||
  FREECAD_EXE.replace(/freecad\.exe$/i, "freecadcmd.exe");
export const FREECAD_OUTPUT_DIR =
  process.env.OPENWOOD_OUTPUT_DIR || join(DATA_DIR, "freecad");
mkdirSync(FREECAD_OUTPUT_DIR, { recursive: true });

const FREECAD_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Payload Python que FreeCAD ejecuta. La orquestacion (esta TS) lo escribe a
 * un fichero temporal y lanza freecad.exe con esa ruta. El payload lee el JSON
 * desde OPENWOOD_JSON y produce un PDF combinado en OPENWOOD_PDF_PATH.
 */
const PY_GENERATE_DRAWINGS = String.raw`
"""OpenWood drawings payload (autogenerado por generate_drawings.ts)."""
import json
import os
import sys
import traceback

import FreeCAD
import FreeCADGui  # noqa: F401  enable Gui-only modules

try:
    from PySide2 import QtCore
    from PySide2.QtWidgets import QApplication
except ImportError:
    from PySide6 import QtCore
    from PySide6.QtWidgets import QApplication

import Part
import TechDraw
import TechDrawGui


PAGE_W = 297.0
PAGE_H = 210.0
MARGIN = 12.0
GAP = 18.0
TITLE_H = 30.0
ORTHO_X = (MARGIN, PAGE_W * 0.58)
ORTHO_Y = (MARGIN + TITLE_H, PAGE_H - MARGIN)
ISO_X = (PAGE_W * 0.62, PAGE_W - MARGIN)
ISO_Y = (MARGIN + TITLE_H, PAGE_H - MARGIN)


def log(msg):
    print("[planos] " + str(msg), flush=True)


def find_template():
    candidates = [
        "A4_Landscape_ISO5457.svg",
        "A4_Landscape_ISO7200TD.svg",
        "Default_Template_A4_Landscape.svg",
        "A4_Landscape_blank.svg",
    ]
    try:
        base = FreeCAD.getResourceDir()
    except Exception:
        base = ""
    if not base:
        return None
    template_dir = os.path.join(base, "Mod", "TechDraw", "Templates")
    if not os.path.isdir(template_dir):
        return None
    for name in candidates:
        path = os.path.join(template_dir, name)
        if os.path.isfile(path):
            return path
    for fname in os.listdir(template_dir):
        if "landscape" in fname.lower() and fname.lower().endswith(".svg"):
            return os.path.join(template_dir, fname)
    return None


def wait_for_view(view, timeout_s=15.0):
    app = QApplication.instance()
    timer = QtCore.QElapsedTimer()
    timer.start()
    while timer.elapsed() / 1000.0 < timeout_s:
        try:
            edges = view.getVisibleEdges() if hasattr(view, "getVisibleEdges") else None
            if edges is not None and len(edges) > 0:
                return True
        except Exception:
            pass
        if app:
            app.processEvents()
        QtCore.QThread.msleep(50)
    return False


def build_shape(piece):
    shape = piece.get("shape", "box")
    dims = piece.get("dimensions", {})
    if shape == "cylinder":
        r = float(dims.get("radius", 0)) or 1.0
        h = float(dims.get("height", 0)) or 1.0
        s = Part.makeCylinder(r, h)
        s.translate(FreeCAD.Vector(0, 0, -h / 2.0))
        return s
    L = float(dims.get("length", 0)) or 1.0
    W = float(dims.get("width", 0)) or 1.0
    H = float(dims.get("height", 0)) or 1.0
    s = Part.makeBox(L, W, H)
    s.translate(FreeCAD.Vector(-L / 2.0, -W / 2.0, -H / 2.0))
    return s


def pick_ortho_scale(piece):
    dims = piece.get("dimensions", {})
    if piece.get("shape") == "cylinder":
        max_w = float(dims.get("radius", 0)) * 2 or 1.0
        max_h = float(dims.get("height", 0)) or 1.0
    else:
        L = float(dims.get("length", 0)) or 1.0
        W = float(dims.get("width", 0)) or 1.0
        H = float(dims.get("height", 0)) or 1.0
        max_w = L + GAP + W
        max_h = H + GAP + W
    avail_w = (ORTHO_X[1] - ORTHO_X[0]) - 10
    avail_h = (ORTHO_Y[1] - ORTHO_Y[0]) - 10
    s = min(avail_w / max_w, avail_h / max_h)
    for nice in [1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01]:
        if s >= nice:
            return nice
    return max(s, 0.005)


def pick_iso_scale(piece):
    dims = piece.get("dimensions", {})
    if piece.get("shape") == "cylinder":
        bbox = max(float(dims.get("radius", 0)) * 2, float(dims.get("height", 0)), 1.0) * 1.3
    else:
        bbox = (float(dims.get("length", 0)) + float(dims.get("width", 0)) + float(dims.get("height", 0)) or 1.0) * 0.7
    avail = min(ISO_X[1] - ISO_X[0], ISO_Y[1] - ISO_Y[0]) - 10
    s = avail / bbox
    for nice in [1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01]:
        if s >= nice:
            return nice
    return max(s, 0.005)


def add_extent_dims(page, view):
    if not wait_for_view(view):
        log("  WARN: view HLR no termino, sin cotas")
        return
    try:
        h_dim = TechDraw.makeExtentDim(view, [], 0)
        v_dim = TechDraw.makeExtentDim(view, [], 1)
        h_dim.FormatSpec = "%.0f mm"
        v_dim.FormatSpec = "%.0f mm"
        page.addView(h_dim)
        page.addView(v_dim)
    except Exception as e:
        log("  WARN cotas: " + str(e))


def _progress(output_dir, piece_id, step):
    """Escribe a disco el ultimo paso completado. Si FreeCAD crashea nativamente
    (heap corruption) este fichero indica donde se quedo."""
    try:
        path = os.path.join(output_dir, "_progress.flag")
        with open(path, "w", encoding="utf-8") as f:
            f.write(piece_id + " :: " + step + "\n")
            f.flush()
            try:
                os.fsync(f.fileno())
            except Exception:
                pass
    except Exception:
        pass


def generate_piece_page(furniture_name, piece, idx, total, output_dir, template):
    piece_id = piece["piece_id"]
    name = piece.get("name", piece_id)
    log("[" + str(idx) + "/" + str(total) + "] " + name)
    _progress(output_dir, piece_id, "start")

    doc = FreeCAD.newDocument(piece_id)
    try:
        _progress(output_dir, piece_id, "build_shape")
        shape = build_shape(piece)
        part_obj = doc.addObject("Part::Feature", piece_id.replace("-", "_"))
        part_obj.Shape = shape
        part_obj.Label = name
        doc.recompute()

        _progress(output_dir, piece_id, "create_page")
        page = doc.addObject("TechDraw::DrawPage", "Page")
        template_obj = doc.addObject("TechDraw::DrawSVGTemplate", "Template")
        if template:
            template_obj.Template = template
        page.Template = template_obj

        try:
            texts = template_obj.EditableTexts
            if isinstance(texts, dict) and texts:
                updates = {
                    "title": furniture_name,
                    "Title": furniture_name,
                    "drawing_title": name,
                    "DrawingTitle": name,
                    "drawing_number": piece_id,
                    "DrawingNumber": piece_id,
                    "scale": "1:1",
                    "Scale": "1:1",
                    "sheet_number": str(idx) + " / " + str(total),
                    "SheetNumber": str(idx) + " / " + str(total),
                    "creator": "OpenWood",
                    "Creator": "OpenWood",
                    "part_material": piece.get("material", ""),
                    "Material": piece.get("material", ""),
                    "company": "OpenWood",
                }
                for key, val in updates.items():
                    if key in texts:
                        texts[key] = str(val)
                template_obj.EditableTexts = texts
        except Exception as e:
            log("  WARN editable texts: " + str(e))

        ortho_scale = pick_ortho_scale(piece)
        iso_scale = pick_iso_scale(piece)

        # En FreeCAD 1.1 view.X y view.Y devuelven Quantity (con unidad mm).
        # Restar un float da "Unit mismatch". Mantenemos los valores como
        # variables Python locales y los asignamos crudos a cada view.
        _progress(output_dir, piece_id, "add_views")
        if piece.get("shape") == "cylinder":
            front_x = (ORTHO_X[0] + ORTHO_X[1]) / 2
            front_y = (ORTHO_Y[0] + ORTHO_Y[1]) / 2 + 25

            front = doc.addObject("TechDraw::DrawViewPart", "Front")
            front.Source = [part_obj]
            front.Direction = FreeCAD.Vector(0, -1, 0)
            front.XDirection = FreeCAD.Vector(1, 0, 0)
            front.Scale = ortho_scale
            front.X = front_x
            front.Y = front_y
            page.addView(front)

            top = doc.addObject("TechDraw::DrawViewPart", "Top")
            top.Source = [part_obj]
            top.Direction = FreeCAD.Vector(0, 0, 1)
            top.XDirection = FreeCAD.Vector(1, 0, 0)
            top.Scale = ortho_scale
            top.X = front_x
            top.Y = front_y - 50
            page.addView(top)
        else:
            front_x = (ORTHO_X[0] + ORTHO_X[1]) / 2
            front_y = (ORTHO_Y[0] + ORTHO_Y[1]) / 2 + 20

            front = doc.addObject("TechDraw::DrawViewPart", "Front")
            front.Source = [part_obj]
            front.Direction = FreeCAD.Vector(0, -1, 0)
            front.XDirection = FreeCAD.Vector(1, 0, 0)
            front.Scale = ortho_scale
            front.X = front_x
            front.Y = front_y
            page.addView(front)

            top = doc.addObject("TechDraw::DrawViewPart", "Top")
            top.Source = [part_obj]
            top.Direction = FreeCAD.Vector(0, 0, 1)
            top.XDirection = FreeCAD.Vector(1, 0, 0)
            top.Scale = ortho_scale
            top.X = front_x
            top.Y = front_y - 45
            page.addView(top)

            right = doc.addObject("TechDraw::DrawViewPart", "Right")
            right.Source = [part_obj]
            right.Direction = FreeCAD.Vector(-1, 0, 0)
            right.XDirection = FreeCAD.Vector(0, -1, 0)
            right.Scale = ortho_scale
            right.X = front_x - 55
            right.Y = front_y
            page.addView(right)

        iso = doc.addObject("TechDraw::DrawViewPart", "Iso")
        iso.Source = [part_obj]
        iso.Direction = FreeCAD.Vector(1, -1, 1)
        iso.XDirection = FreeCAD.Vector(1, 1, 0)
        iso.Scale = iso_scale
        iso.X = (ISO_X[0] + ISO_X[1]) / 2
        iso.Y = (ISO_Y[0] + ISO_Y[1]) / 2
        page.addView(iso)

        _progress(output_dir, piece_id, "recompute")
        doc.recompute()
        _progress(output_dir, piece_id, "wait_hlr")
        wait_for_view(iso, timeout_s=30.0)
        # Cotas DESHABILITADAS temporalmente: makeExtentDim parece causar
        # heap corruption en FreeCAD 1.1 (HLR async + dim object lifecycle).
        # Las añadiremos cuando aislemos el crash.

        # Drenar la cola de eventos varias veces para que TechDraw acabe HLR
        # antes de exportar. Cerrar antes de tiempo provoca heap corruption.
        _progress(output_dir, piece_id, "drain_events_pre_export")
        app = QApplication.instance()
        for _ in range(50):
            if app:
                app.processEvents()
            QtCore.QThread.msleep(60)

        pdf_path = os.path.join(output_dir, piece_id + ".pdf")
        _progress(output_dir, piece_id, "export_pdf_call")
        TechDrawGui.exportPageAsPdf(page, pdf_path)
        _progress(output_dir, piece_id, "export_pdf_done")

        # Esperar despues del export tambien antes de seguir a la siguiente pieza,
        # para no acumular operaciones en vuelo.
        for _ in range(20):
            if app:
                app.processEvents()
            QtCore.QThread.msleep(50)

        _progress(output_dir, piece_id, "complete")
        log("  -> " + pdf_path)
        return pdf_path
    finally:
        # No cerramos el documento aqui: TechDraw puede tener tareas async
        # pendientes que hagan use-after-free. FreeCAD limpia al salir del proceso.
        pass


def merge_pdfs(pdf_paths, output_path):
    if not pdf_paths:
        return False
    if len(pdf_paths) == 1:
        with open(pdf_paths[0], "rb") as src, open(output_path, "wb") as dst:
            dst.write(src.read())
        return True
    try:
        from pypdf import PdfWriter
        writer = PdfWriter()
        for p in pdf_paths:
            writer.append(p)
        with open(output_path, "wb") as f:
            writer.write(f)
        writer.close()
        return True
    except ImportError:
        log("WARN pypdf no instalado, sirviendo solo el primer PDF")
        with open(pdf_paths[0], "rb") as src, open(output_path, "wb") as dst:
            dst.write(src.read())
        return True


def run():
    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path or not os.path.isfile(json_path):
        raise RuntimeError("OPENWOOD_JSON invalido: " + repr(json_path))
    output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "").strip()
    if not output_root:
        raise RuntimeError("OPENWOOD_OUTPUT_DIR no definido")
    pdf_path = os.environ.get("OPENWOOD_PDF_PATH", "").strip()
    if not pdf_path:
        raise RuntimeError("OPENWOOD_PDF_PATH no definido")

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    furniture_id = data["furniture_id"]
    furniture_name = data.get("furniture_name", furniture_id)
    pieces = [p for p in data.get("pieces", []) if p.get("shape") in ("box", "cylinder")]
    if not pieces:
        raise RuntimeError("Sin piezas estructurales para planos")

    output_dir = os.path.join(output_root, furniture_id)
    os.makedirs(output_dir, exist_ok=True)
    log("Mueble: " + furniture_name)
    log("Piezas: " + str(len(pieces)))

    template = find_template()
    if template:
        log("Template: " + template)
    else:
        log("WARN: sin template A4 horizontal")

    pdfs = []
    for idx, piece in enumerate(pieces, start=1):
        try:
            p = generate_piece_page(furniture_name, piece, idx, len(pieces), output_dir, template)
            pdfs.append(p)
        except Exception as e:
            log("  ERROR " + str(piece.get("piece_id")) + ": " + str(e))
            traceback.print_exc()

    if not pdfs:
        raise RuntimeError("Ningun PDF generado")

    merge_pdfs(pdfs, pdf_path)
    log("Combinado: " + pdf_path)
    with open(os.path.join(output_dir, "_done.flag"), "w", encoding="utf-8") as f:
        f.write("ok\n")


def main():
    try:
        run()
        log("OK")
    except Exception:
        log("ERROR")
        traceback.print_exc()
        try:
            output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "")
            json_path = os.environ.get("OPENWOOD_JSON", "")
            if output_root and json_path and os.path.isfile(json_path):
                with open(json_path, "r", encoding="utf-8") as f:
                    fid = json.load(f).get("furniture_id", "_unknown")
                od = os.path.join(output_root, fid)
                os.makedirs(od, exist_ok=True)
                with open(os.path.join(od, "_error.flag"), "w", encoding="utf-8") as f:
                    f.write(traceback.format_exc())
        except Exception:
            pass
    finally:
        try:
            QtCore.QTimer.singleShot(500, lambda: FreeCADGui.getMainWindow().close())
        except Exception:
            sys.exit(0)


QtCore.QTimer.singleShot(1500, main)
`;

export type DrawingsJob = {
  furnitureId: string;
  payload: Record<string, unknown>;
};

export async function generateDrawings(job: DrawingsJob): Promise<{ pdfPath: string }> {
  const jobsDir = join(FREECAD_OUTPUT_DIR, "_jobs");
  mkdirSync(jobsDir, { recursive: true });

  const stamp = Date.now();
  const jsonPath = join(jobsDir, `drawings-${stamp}.json`);
  const scriptPath = join(jobsDir, `drawings-${stamp}.py`);
  const pdfPath = join(
    FREECAD_OUTPUT_DIR,
    job.furnitureId,
    `${job.furnitureId}.pdf`,
  );
  mkdirSync(join(FREECAD_OUTPUT_DIR, job.furnitureId), { recursive: true });

  writeFileSync(jsonPath, JSON.stringify(job.payload, null, 2), "utf-8");
  writeFileSync(scriptPath, PY_GENERATE_DRAWINGS, "utf-8");

  await runFreeCAD(scriptPath, {
    OPENWOOD_JSON: jsonPath,
    OPENWOOD_OUTPUT_DIR: FREECAD_OUTPUT_DIR,
    OPENWOOD_PDF_PATH: pdfPath,
  });

  // Validar que FreeCAD haya generado el marker de exito
  const doneFlag = join(FREECAD_OUTPUT_DIR, job.furnitureId, "_done.flag");
  const errorFlag = join(FREECAD_OUTPUT_DIR, job.furnitureId, "_error.flag");
  try {
    const errTxt = readFileSync(errorFlag, "utf-8");
    throw new Error(`FreeCAD reporto error: ${errTxt.split("\n").slice(-3).join(" ")}`);
  } catch (e) {
    if (e instanceof Error && /reporto error/.test(e.message)) throw e;
    // _error.flag no existe -> seguir
  }
  try {
    readFileSync(doneFlag, "utf-8");
  } catch {
    throw new Error("FreeCAD termino sin generar marker de exito");
  }

  return { pdfPath };
}

function runFreeCAD(scriptPath: string, env: Record<string, string>): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(FREECAD_EXE, [scriptPath], {
      env: { ...process.env, ...env },
    });

    let lastError = "";
    proc.stdout.on("data", (d: Buffer) => {
      const txt = d.toString("utf-8");
      if (process.env.OPENWOOD_VERBOSE) process.stdout.write(txt);
    });
    proc.stderr.on("data", (d: Buffer) => {
      const txt = d.toString("utf-8");
      lastError = txt;
      if (process.env.OPENWOOD_VERBOSE) process.stderr.write(txt);
    });

    const killTimer = setTimeout(() => {
      try { proc.kill("SIGKILL"); } catch { /* noop */ }
      rejectPromise(new Error(`FreeCAD excedio ${FREECAD_TIMEOUT_MS / 1000}s`));
    }, FREECAD_TIMEOUT_MS);

    proc.on("error", (err) => {
      clearTimeout(killTimer);
      rejectPromise(
        new Error(
          `No se pudo lanzar FreeCAD en ${FREECAD_EXE}: ${err.message}. ` +
            `Define FREECAD_EXE en .env si esta en otra ruta.`,
        ),
      );
    });

    proc.on("close", (code) => {
      clearTimeout(killTimer);
      if (code === 0 || code === null) resolvePromise();
      else rejectPromise(new Error(`FreeCAD termino con codigo ${code}: ${lastError.slice(-200)}`));
    });
  });
}
