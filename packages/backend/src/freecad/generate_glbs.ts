import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { FREECAD_EXE, FREECAD_OUTPUT_DIR } from "./generate_drawings.js";

const FREECAD_TIMEOUT_MS = 10 * 60 * 1000;

const PY_GENERATE_GLBS = String.raw`
"""OpenWood GLBs payload (autogenerado por generate_glbs.ts)."""
import json
import os
import traceback

import FreeCAD
import FreeCADGui  # noqa: F401

try:
    from PySide2 import QtCore
except ImportError:
    from PySide6 import QtCore

import Import
import Mesh
import MeshPart
import Part


def log(msg):
    print("[glbs] " + str(msg), flush=True)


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


def export_piece_glb(piece, output_dir):
    piece_id = piece["piece_id"]
    log("export " + piece_id)
    doc = FreeCAD.newDocument(piece_id)
    try:
        shape = build_shape(piece)
        part_obj = doc.addObject("Part::Feature", piece_id.replace("-", "_"))
        part_obj.Shape = shape
        part_obj.Label = piece.get("name", piece_id)
        doc.recompute()

        glb_path = os.path.join(output_dir, piece_id + ".glb")
        try:
            Import.export([part_obj], glb_path)
            if os.path.isfile(glb_path) and os.path.getsize(glb_path) > 200:
                log("  -> " + glb_path)
                return glb_path
        except Exception as e:
            log("  Import.export fallo: " + str(e))

        mesh = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.5, AngularDeflection=0.5)
        mesh_obj = doc.addObject("Mesh::Feature", piece_id.replace("-", "_") + "_mesh")
        mesh_obj.Mesh = mesh
        Mesh.export([mesh_obj], glb_path)
        if not os.path.isfile(glb_path) or os.path.getsize(glb_path) < 200:
            raise RuntimeError("GLB no generado")
        log("  -> " + glb_path + " (fallback mesh)")
        return glb_path
    finally:
        try:
            FreeCAD.closeDocument(doc.Name)
        except Exception:
            pass


def run():
    json_path = os.environ.get("OPENWOOD_JSON", "").strip()
    if not json_path or not os.path.isfile(json_path):
        raise RuntimeError("OPENWOOD_JSON invalido: " + repr(json_path))
    output_root = os.environ.get("OPENWOOD_OUTPUT_DIR", "").strip()
    if not output_root:
        raise RuntimeError("OPENWOOD_OUTPUT_DIR no definido")

    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    furniture_id = data["furniture_id"]
    pieces = [p for p in data.get("pieces", []) if p.get("shape") in ("box", "cylinder")]
    output_dir = os.path.join(output_root, furniture_id)
    os.makedirs(output_dir, exist_ok=True)
    log("Piezas: " + str(len(pieces)) + " -> " + output_dir)

    ok = 0
    failed = []
    for piece in pieces:
        try:
            export_piece_glb(piece, output_dir)
            ok += 1
        except Exception as e:
            log("  ERROR " + str(piece.get("piece_id")) + ": " + str(e))
            traceback.print_exc()
            failed.append(piece.get("piece_id"))

    with open(os.path.join(output_dir, "_done.flag"), "w", encoding="utf-8") as f:
        f.write("ok=" + str(ok) + "\nfailed=" + ",".join(failed or []) + "\n")
    log("OK " + str(ok) + "/" + str(len(pieces)))


def main():
    try:
        run()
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
            pass


QtCore.QTimer.singleShot(1500, main)
`;

export type GlbsJob = {
  furnitureId: string;
  payload: Record<string, unknown>;
};

export async function generateGlbs(
  job: GlbsJob,
): Promise<{ outputDir: string; piezas: string[] }> {
  const jobsDir = join(FREECAD_OUTPUT_DIR, "_jobs");
  mkdirSync(jobsDir, { recursive: true });
  const stamp = Date.now();
  const jsonPath = join(jobsDir, `glbs-${stamp}.json`);
  const scriptPath = join(jobsDir, `glbs-${stamp}.py`);

  writeFileSync(jsonPath, JSON.stringify(job.payload, null, 2), "utf-8");
  writeFileSync(scriptPath, PY_GENERATE_GLBS, "utf-8");

  const outputDir = join(FREECAD_OUTPUT_DIR, job.furnitureId);
  mkdirSync(outputDir, { recursive: true });

  await runFreeCAD(scriptPath, {
    OPENWOOD_JSON: jsonPath,
    OPENWOOD_OUTPUT_DIR: FREECAD_OUTPUT_DIR,
  });

  const errorFlag = join(outputDir, "_error.flag");
  if (existsSync(errorFlag)) {
    const err = readFileSync(errorFlag, "utf-8");
    throw new Error(`FreeCAD reporto error: ${err.split("\n").slice(-3).join(" ")}`);
  }
  const doneFlag = join(outputDir, "_done.flag");
  if (!existsSync(doneFlag)) throw new Error("FreeCAD termino sin marker _done.flag");

  const pieces = (job.payload.pieces ?? []) as Array<{ piece_id: string }>;
  const piezas = pieces
    .map((p) => p.piece_id)
    .filter((id) => existsSync(join(outputDir, `${id}.glb`)));

  return { outputDir, piezas };
}

function runFreeCAD(scriptPath: string, env: Record<string, string>): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(FREECAD_EXE, [scriptPath], {
      env: { ...process.env, ...env },
    });

    let lastError = "";
    proc.stdout.on("data", (d: Buffer) => {
      if (process.env.OPENWOOD_VERBOSE) process.stdout.write(d.toString("utf-8"));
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
