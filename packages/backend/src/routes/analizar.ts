import { join } from "node:path";

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  type HardwareItem,
  type Pieza,
  piezaCreateSchema,
  piezaPatchSchema,
  type UnsupportedPiece,
} from "shared/furniture-schemas";
import * as z from "zod";

import { DATA_DIR, db } from "../db/client.js";
import { analyzeImage } from "../gemini/analyze.js";
import { priceForBox, priceForCylinder, unitPriceForHardware } from "../pricing.js";

const paramSchema = z.object({ id: z.coerce.number().int().positive() });
const piezaIdParamSchema = z.object({ piezaId: z.coerce.number().int().positive() });

type ImagenRow = { id: number; extension: string };

type PiezaRow = {
  id: number;
  nombre: string | null;
  ancho: number;
  alto: number;
  grosor: number;
  radio: number;
  material: string;
  precio: number;
  features: string | null;
  tipo: string | null;
  descripcion: string | null;
};

type PiezaJoinedRow = PiezaRow & { proyecto_id: number; cantidad: number };

function rowToPieza(row: PiezaJoinedRow): Pieza {
  return {
    id: row.id,
    proyecto_id: row.proyecto_id,
    cantidad: row.cantidad,
    nombre: row.nombre,
    ancho: row.ancho,
    alto: row.alto,
    grosor: row.grosor,
    radio: row.radio,
    material: row.material,
    precio: row.precio,
    features: row.features ? JSON.parse(row.features) : [],
    shape: row.radio > 0 ? "cylinder" : "box",
    tipo: row.tipo === "herraje" ? "herraje" : "pieza",
    descripcion: row.descripcion,
  };
}

function loadPieza(piezaId: number, proyectoId: number): Pieza | null {
  const row = db
    .prepare(
      `SELECT p.*, pp.proyecto_id, pp.cantidad
       FROM piezas p
       JOIN proyecto_piezas pp ON pp.pieza_id = p.id
       WHERE p.id = ? AND pp.proyecto_id = ?`,
    )
    .get(piezaId, proyectoId) as PiezaJoinedRow | undefined;
  return row ? rowToPieza(row) : null;
}

function persistAnalysis(
  proyectoId: number,
  furnitureName: string,
  analysisNotes: string,
  rawJson: string,
  pieces: Array<{
    piece_id: string;
    name: string;
    shape: "box" | "cylinder";
    dimensions: { length: number; width: number; height: number; radius: number };
    features: unknown[];
    material: string;
    quantity: number;
  }>,
  hardware: HardwareItem[],
): { piezaIds: number[] } {
  const insertPieza = db.prepare(
    `INSERT INTO piezas (nombre, ancho, alto, grosor, radio, material, precio, features, tipo, descripcion)
     VALUES (@nombre, @ancho, @alto, @grosor, @radio, @material, @precio, @features, @tipo, @descripcion)`,
  );
  const linkProyectoPieza = db.prepare(
    `INSERT INTO proyecto_piezas (proyecto_id, pieza_id, cantidad)
     VALUES (?, ?, ?)
     ON CONFLICT(proyecto_id, pieza_id) DO UPDATE SET cantidad = excluded.cantidad`,
  );
  const updateProyecto = db.prepare(
    `UPDATE proyecto
     SET gemini_output = @gemini_output,
         analysis_notes = @analysis_notes,
         nombre = CASE WHEN nombre IS NULL OR nombre = '' THEN @nombre ELSE nombre END
     WHERE id = @id`,
  );
  const clearLinks = db.prepare("DELETE FROM proyecto_piezas WHERE proyecto_id = ?");

  const tx = db.transaction(() => {
    clearLinks.run(proyectoId);
    updateProyecto.run({
      id: proyectoId,
      gemini_output: rawJson,
      analysis_notes: analysisNotes,
      nombre: furnitureName,
    });
    const ids: number[] = [];
    for (const p of pieces) {
      const dims = p.dimensions;
      const isCylinder = p.shape === "cylinder" || (dims.radius > 0 && dims.length === 0);
      const heightMm = dims.height;
      const lengthMm = isCylinder ? dims.radius * 2 : dims.length;
      const widthMm = isCylinder ? dims.radius * 2 : dims.width;
      const radiusMm = isCylinder ? dims.radius : 0;
      const precio = isCylinder
        ? priceForCylinder(radiusMm, heightMm, p.material)
        : priceForBox(lengthMm, widthMm, heightMm, p.material);
      const res = insertPieza.run({
        nombre: p.name,
        ancho: lengthMm,
        alto: heightMm,
        grosor: widthMm,
        radio: radiusMm,
        material: p.material,
        precio,
        features: JSON.stringify(p.features ?? []),
        tipo: "pieza",
        descripcion: null,
      });
      const piezaId = Number(res.lastInsertRowid);
      linkProyectoPieza.run(proyectoId, piezaId, p.quantity);
      ids.push(piezaId);
    }
    for (const h of hardware) {
      const precio = unitPriceForHardware(h.name);
      const res = insertPieza.run({
        nombre: h.name,
        ancho: 0,
        alto: 0,
        grosor: 0,
        radio: 0,
        material: "acero",
        precio,
        features: "[]",
        tipo: "herraje",
        descripcion: h.description ?? null,
      });
      const piezaId = Number(res.lastInsertRowid);
      linkProyectoPieza.run(proyectoId, piezaId, h.quantity);
      ids.push(piezaId);
    }
    return ids;
  });

  return { piezaIds: tx() };
}

export const analizarRoutes = new Hono()
  .get("/:id/piezas", zValidator("param", paramSchema), (c) => {
    const { id } = c.req.valid("param");
    const rows = db
      .prepare(
        `SELECT p.*, pp.proyecto_id, pp.cantidad
         FROM piezas p
         JOIN proyecto_piezas pp ON pp.pieza_id = p.id
         WHERE pp.proyecto_id = ?
         ORDER BY (CASE WHEN p.tipo = 'herraje' THEN 1 ELSE 0 END), p.id ASC`,
      )
      .all(id) as PiezaJoinedRow[];
    return c.json(rows.map(rowToPieza));
  })
  .post(
    "/:id/piezas",
    zValidator("param", paramSchema),
    zValidator("json", piezaCreateSchema),
    (c) => {
      const { id: proyectoId } = c.req.valid("param");
      const data = c.req.valid("json");

      const proyecto = db.prepare("SELECT id FROM proyecto WHERE id = ?").get(proyectoId);
      if (!proyecto) throw new HTTPException(404, { message: "Proyecto no encontrado" });

      const tx = db.transaction(() => {
        const insertRes = db
          .prepare(
            `INSERT INTO piezas (nombre, ancho, alto, grosor, radio, material, precio, features, tipo, descripcion)
             VALUES (@nombre, @ancho, @alto, @grosor, @radio, @material, @precio, '[]', @tipo, @descripcion)`,
          )
          .run({
            nombre: data.nombre,
            ancho: data.ancho,
            alto: data.alto,
            grosor: data.grosor,
            radio: data.radio,
            material: data.tipo === "herraje" ? "acero" : data.material,
            precio: data.precio,
            tipo: data.tipo,
            descripcion: data.descripcion,
          });
        const piezaId = Number(insertRes.lastInsertRowid);
        db.prepare(
          "INSERT INTO proyecto_piezas (proyecto_id, pieza_id, cantidad) VALUES (?, ?, ?)",
        ).run(proyectoId, piezaId, data.cantidad);
        return piezaId;
      });

      const piezaId = tx();
      const pieza = loadPieza(piezaId, proyectoId);
      if (!pieza) throw new HTTPException(500, { message: "No se pudo crear la pieza" });
      return c.json(pieza, 201);
    },
  )
  .patch(
    "/:id/piezas/:piezaId",
    zValidator("param", paramSchema.extend(piezaIdParamSchema.shape)),
    zValidator("json", piezaPatchSchema),
    (c) => {
      const { id: proyectoId, piezaId } = c.req.valid("param");
      const patch = c.req.valid("json");

      const existing = loadPieza(piezaId, proyectoId);
      if (!existing) throw new HTTPException(404, { message: "Pieza no encontrada en el proyecto" });

      const tx = db.transaction(() => {
        const updates: string[] = [];
        const values: Record<string, unknown> = { id: piezaId };
        for (const key of [
          "nombre",
          "ancho",
          "alto",
          "grosor",
          "radio",
          "material",
          "precio",
          "descripcion",
        ] as const) {
          if (patch[key] !== undefined) {
            updates.push(`${key} = @${key}`);
            values[key] = patch[key];
          }
        }
        if (updates.length > 0) {
          db.prepare(`UPDATE piezas SET ${updates.join(", ")} WHERE id = @id`).run(values);
        }
        if (patch.cantidad !== undefined) {
          db.prepare(
            "UPDATE proyecto_piezas SET cantidad = ? WHERE proyecto_id = ? AND pieza_id = ?",
          ).run(patch.cantidad, proyectoId, piezaId);
        }
      });
      tx();

      const pieza = loadPieza(piezaId, proyectoId);
      if (!pieza) throw new HTTPException(404, { message: "Pieza no encontrada" });
      return c.json(pieza);
    },
  )
  .delete(
    "/:id/piezas/:piezaId",
    zValidator("param", paramSchema.extend(piezaIdParamSchema.shape)),
    (c) => {
      const { id: proyectoId, piezaId } = c.req.valid("param");
      const existing = loadPieza(piezaId, proyectoId);
      if (!existing) throw new HTTPException(404, { message: "Pieza no encontrada" });
      const tx = db.transaction(() => {
        db.prepare(
          "DELETE FROM proyecto_piezas WHERE proyecto_id = ? AND pieza_id = ?",
        ).run(proyectoId, piezaId);
        const otherLinks = (
          db
            .prepare("SELECT COUNT(*) AS n FROM proyecto_piezas WHERE pieza_id = ?")
            .get(piezaId) as { n: number }
        ).n;
        if (otherLinks === 0) {
          db.prepare("DELETE FROM piezas WHERE id = ?").run(piezaId);
        }
      });
      tx();
      return c.body(null, 204);
    },
  )
  .post("/:id/analizar", zValidator("param", paramSchema), async (c) => {
    const { id: proyectoId } = c.req.valid("param");

    const proyecto = db.prepare("SELECT id FROM proyecto WHERE id = ?").get(proyectoId);
    if (!proyecto) throw new HTTPException(404, { message: "Proyecto no encontrado" });

    const imagen = db
      .prepare("SELECT id, extension FROM imagen WHERE proyecto_id = ? ORDER BY id DESC LIMIT 1")
      .get(proyectoId) as ImagenRow | undefined;
    if (!imagen)
      throw new HTTPException(400, {
        message: "El proyecto no tiene imagen para analizar",
      });

    const imagePath = join(DATA_DIR, "imagen", `${imagen.id}.${imagen.extension}`);

    const geminiKey = c.req.header("x-gemini-key");

    let raw: string;
    let furnitureName: string;
    let analysisNotes: string;
    let unsupported: UnsupportedPiece[];
    let hardware: HardwareItem[];
    let pieces: Parameters<typeof persistAnalysis>[4];
    try {
      const { raw: r, data } = await analyzeImage(imagePath, imagen.extension, geminiKey);
      raw = r;
      furnitureName = data.furniture_name;
      analysisNotes = data.analysis_notes;
      unsupported = data.unsupported_pieces;
      hardware = data.hardware ?? [];
      pieces = data.pieces.map((p) => ({
        piece_id: p.piece_id,
        name: p.name,
        shape: p.shape,
        dimensions: p.dimensions,
        features: p.features,
        material: p.material,
        quantity: p.quantity,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al analizar la imagen";
      throw new HTTPException(502, { message });
    }

    const { piezaIds } = persistAnalysis(
      proyectoId,
      furnitureName,
      analysisNotes,
      raw,
      pieces,
      hardware,
    );

    const piezas: Pieza[] = piezaIds
      .map((id) => loadPieza(id, proyectoId))
      .filter((p): p is Pieza => p !== null);

    return c.json({
      proyecto_id: proyectoId,
      analysis_notes: analysisNotes,
      furniture_name: furnitureName,
      piezas,
      unsupported_pieces: unsupported,
    });
  });
