import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as z from "zod";

import { DATA_DIR, db } from "../db/client.js";

const proyectoParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});
const imagenParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const ALLOWED_MIMES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

type ImagenRow = {
  id: number;
  proyecto_id: number;
  extension: string;
  created_at: string;
};

function imagenPath(id: number, extension: string) {
  return join(DATA_DIR, "imagen", `${id}.${extension}`);
}

export const imagenUploadRoutes = new Hono().post(
  "/:id/imagen",
  zValidator("param", proyectoParamSchema),
  async (c) => {
    const { id: proyecto_id } = c.req.valid("param");
    const proyecto = db.prepare("SELECT id FROM proyecto WHERE id = ?").get(proyecto_id);
    if (!proyecto) throw new HTTPException(404, { message: "Proyecto no encontrado" });

    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File))
      throw new HTTPException(400, {
        message: "Falta el archivo (campo 'file')",
      });

    const extension = ALLOWED_MIMES[file.type];
    if (!extension)
      throw new HTTPException(400, {
        message: `Tipo no soportado: ${file.type || "desconocido"}. Usa JPG, PNG o WebP.`,
      });

    const result = db
      .prepare("INSERT INTO imagen (proyecto_id, extension) VALUES (@proyecto_id, @extension)")
      .run({ proyecto_id, extension });

    const imagenId = Number(result.lastInsertRowid);
    const buf = Buffer.from(await file.arrayBuffer());
    await writeFile(imagenPath(imagenId, extension), buf);

    const row = db.prepare("SELECT * FROM imagen WHERE id = ?").get(imagenId) as ImagenRow;
    return c.json(row, 201);
  },
);

export const imagenServeRoutes = new Hono().get(
  "/:id",
  zValidator("param", imagenParamSchema),
  (c) => {
    const { id } = c.req.valid("param");
    const row = db.prepare("SELECT * FROM imagen WHERE id = ?").get(id) as ImagenRow | undefined;
    if (!row) throw new HTTPException(404, { message: "Imagen no encontrada" });
    const path = imagenPath(row.id, row.extension);
    if (!existsSync(path)) throw new HTTPException(404, { message: "Archivo no encontrado" });
    const data = readFileSync(path);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": MIME_BY_EXT[row.extension] ?? "application/octet-stream",
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  },
);
