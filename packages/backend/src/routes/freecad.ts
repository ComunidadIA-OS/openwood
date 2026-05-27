import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { stream } from "hono/streaming";
import * as z from "zod";

import { db } from "../db/client.js";
import { FREECAD_OUTPUT_DIR, generateDrawings } from "../freecad/generate_drawings.js";
import { generateGlbs } from "../freecad/generate_glbs.js";

const paramSchema = z.object({ id: z.coerce.number().int().positive() });
const piezaParamSchema = paramSchema.extend({ piezaId: z.coerce.number().int().positive() });

type PiezaCtxRow = {
  id: number;
  nombre: string | null;
  ancho: number;
  alto: number;
  grosor: number;
  radio: number;
  material: string;
  cantidad: number;
  tipo: string | null;
  descripcion: string | null;
  features: string | null;
};

function slugify(input: string, fallback: string): string {
  const cleaned = input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ñ/gi, "n")
    .replace(/[^a-zA-Z0-9\s-]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  return cleaned || fallback;
}

function buildJob(proyectoId: number): { furnitureId: string; payload: Record<string, unknown> } {
  const proyecto = db
    .prepare("SELECT id, nombre, analysis_notes FROM proyecto WHERE id = ?")
    .get(proyectoId) as
    | { id: number; nombre: string | null; analysis_notes: string | null }
    | undefined;
  if (!proyecto) throw new HTTPException(404, { message: "Proyecto no encontrado" });

  const rows = db
    .prepare(
      `SELECT p.id, p.nombre, p.ancho, p.alto, p.grosor, p.radio, p.material,
              p.tipo, p.descripcion, p.features, pp.cantidad
       FROM piezas p
       JOIN proyecto_piezas pp ON pp.pieza_id = p.id
       WHERE pp.proyecto_id = ? AND p.tipo IS NOT 'herraje'
       ORDER BY p.id ASC`,
    )
    .all(proyectoId) as PiezaCtxRow[];

  const used = new Set<string>();
  function uniqueSlug(name: string, fallback: string): string {
    const base = slugify(name, fallback);
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let i = 2;
    while (used.has(`${base}-${i}`)) i++;
    const next = `${base}-${i}`;
    used.add(next);
    return next;
  }

  const pieces = rows.map((row) => {
    const isCylinder = row.radio > 0;
    const slug = uniqueSlug(row.nombre ?? `pieza-${row.id}`, `pieza-${row.id}`);
    let features: unknown[] = [];
    if (row.features) {
      try {
        const parsed = JSON.parse(row.features);
        if (Array.isArray(parsed)) features = parsed;
      } catch {
        // features corrupto, ignorar
      }
    }
    return {
      piece_id: slug,
      _db_id: row.id,
      name: row.nombre ?? slug,
      type: "simple",
      shape: isCylinder ? "cylinder" : "box",
      dimensions: isCylinder
        ? { radius: row.radio, height: row.alto }
        : { length: row.ancho, width: row.grosor, height: row.alto },
      features,
      material: row.material || "pino",
      quantity: row.cantidad,
    };
  });

  const furnitureId = slugify(proyecto.nombre ?? `proyecto-${proyecto.id}`, `proyecto-${proyecto.id}`);
  return {
    furnitureId,
    payload: {
      furniture_id: furnitureId,
      furniture_name: proyecto.nombre ?? `Proyecto ${proyecto.id}`,
      unit: "mm",
      pieces,
      hardware: [],
      unsupported_pieces: [],
      analysis_notes: proyecto.analysis_notes ?? "",
    },
  };
}

// Progreso de planos: Python escribe a <output_dir>/_progress.json en cada
// transicion (bypass del stdout buffering de FreeCAD GUI). El GET lee el
// archivo. El POST resetea al iniciar y escribe "done"/"error" al terminar.
function progressFilePath(furnitureId: string): string {
  return join(FREECAD_OUTPUT_DIR, furnitureId, "_progress.json");
}

function writeProgress(furnitureId: string, state: object): void {
  const path = progressFilePath(furnitureId);
  mkdirSync(join(FREECAD_OUTPUT_DIR, furnitureId), { recursive: true });
  writeFileSync(path, JSON.stringify(state), "utf-8");
}

function scheduleProgressCleanup(furnitureId: string): void {
  setTimeout(() => {
    try {
      unlinkSync(progressFilePath(furnitureId));
    } catch {
      // archivo ya borrado o nunca existio
    }
  }, 30_000);
}

export const freecadRoutes = new Hono()
  .post("/:id/planos", zValidator("param", paramSchema), async (c) => {
    const { id } = c.req.valid("param");
    const job = buildJob(id);
    writeProgress(job.furnitureId, { phase: "starting" });
    try {
      const { pdfPath } = await generateDrawings(job);
      writeProgress(job.furnitureId, { phase: "done" });
      scheduleProgressCleanup(job.furnitureId);
      return c.json({
        proyecto_id: id,
        furniture_id: job.furnitureId,
        pdf_url: `/api/proyectos/${id}/planos/pdf`,
        size_bytes: statSync(pdfPath).size,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error generando planos";
      writeProgress(job.furnitureId, { phase: "error", message });
      scheduleProgressCleanup(job.furnitureId);
      throw new HTTPException(502, { message });
    }
  })
  .get("/:id/planos/progress", zValidator("param", paramSchema), (c) => {
    const { id } = c.req.valid("param");
    c.header("Cache-Control", "no-store");
    try {
      const job = buildJob(id);
      const txt = readFileSync(progressFilePath(job.furnitureId), "utf-8");
      return c.json(JSON.parse(txt));
    } catch {
      return c.json({ phase: "idle" as const });
    }
  })
  .get("/:id/planos/pdf", zValidator("param", paramSchema), async (c) => {
    const { id } = c.req.valid("param");
    const job = buildJob(id);
    const pdfPath = join(FREECAD_OUTPUT_DIR, job.furnitureId, `${job.furnitureId}.pdf`);
    if (!existsSync(pdfPath)) {
      throw new HTTPException(404, {
        message: "PDF no generado todavia, lanza POST /planos primero",
      });
    }
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `attachment; filename="${job.furnitureId}.pdf"`);
    c.header("Cache-Control", "no-store");
    return stream(c, async (s) => {
      const file = createReadStream(pdfPath);
      for await (const chunk of file) await s.write(chunk as Buffer);
    });
  })
  .post("/:id/glbs", zValidator("param", paramSchema), async (c) => {
    const { id } = c.req.valid("param");
    const job = buildJob(id);
    try {
      const result = await generateGlbs(job);
      const piezasMap = (job.payload.pieces as Array<{ piece_id: string; _db_id: number }>).map(
        (p) => ({
          pieza_id: p._db_id,
          piece_id: p.piece_id,
          glb_url: result.piezas.includes(p.piece_id)
            ? `/api/proyectos/${id}/glbs/${p._db_id}/file`
            : null,
        }),
      );
      return c.json({
        proyecto_id: id,
        furniture_id: job.furnitureId,
        piezas: piezasMap,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error generando GLBs";
      throw new HTTPException(502, { message });
    }
  })
  .get(
    "/:id/glbs/:piezaId/file",
    zValidator("param", piezaParamSchema),
    async (c) => {
      const { id, piezaId } = c.req.valid("param");
      const job = buildJob(id);
      const piece = (job.payload.pieces as Array<{ piece_id: string; _db_id: number }>).find(
        (p) => p._db_id === piezaId,
      );
      if (!piece) {
        throw new HTTPException(404, { message: "Pieza no pertenece al proyecto" });
      }
      const glbPath = join(FREECAD_OUTPUT_DIR, job.furnitureId, `${piece.piece_id}.glb`);
      if (!existsSync(glbPath)) {
        throw new HTTPException(404, {
          message: "GLB no generado todavia, lanza POST /glbs primero",
        });
      }
      c.header("Content-Type", "model/gltf-binary");
      c.header("Content-Disposition", `attachment; filename="${piece.piece_id}.glb"`);
      c.header("Cache-Control", "no-store");
      return stream(c, async (s) => {
        const file = createReadStream(glbPath);
        for await (const chunk of file) await s.write(chunk as Buffer);
      });
    },
  );
