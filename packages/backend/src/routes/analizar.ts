import { join } from "node:path";

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type Pieza, type UnsupportedPiece } from "shared/furniture-schemas";
import * as z from "zod";

import { DATA_DIR, db } from "../db/client.js";
import { analyzeImage } from "../gemini/analyze.js";
import { priceForBox, priceForCylinder } from "../pricing.js";

const paramSchema = z.object({ id: z.coerce.number().int().positive() });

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
};

function persistAnalysis(
  proyectoId: number,
  furnitureName: string,
  analysisNotes: string,
  rawJson: string,
  pieces: Array<{
    piece_id: string;
    name: string;
    shape: "box" | "cylinder";
    dimensions:
      | { length: number; width: number; height: number }
      | { radius: number; height: number };
    features: unknown[];
    material: string;
    quantity: number;
  }>,
): { piezaIds: number[] } {
  const insertPieza = db.prepare(
    `INSERT INTO piezas (nombre, ancho, alto, grosor, radio, material, precio, features)
     VALUES (@nombre, @ancho, @alto, @grosor, @radio, @material, @precio, @features)`,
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
      const isCylinder = p.shape === "cylinder";
      const dims = p.dimensions as {
        length?: number;
        width?: number;
        height: number;
        radius?: number;
      };
      const heightMm = dims.height;
      const lengthMm = isCylinder ? (dims.radius ?? 0) * 2 : (dims.length ?? 0);
      const widthMm = isCylinder ? (dims.radius ?? 0) * 2 : (dims.width ?? 0);
      const radiusMm = isCylinder ? (dims.radius ?? 0) : 0;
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
      });
      const piezaId = Number(res.lastInsertRowid);
      linkProyectoPieza.run(proyectoId, piezaId, p.quantity);
      ids.push(piezaId);
    }
    return ids;
  });

  return { piezaIds: tx() };
}

type PiezaJoinedRow = PiezaRow & { proyecto_id: number; cantidad: number };

export const analizarRoutes = new Hono()
  .get("/:id/piezas", zValidator("param", paramSchema), (c) => {
    const { id } = c.req.valid("param");
    const rows = db
      .prepare(
        `SELECT p.*, pp.proyecto_id, pp.cantidad
         FROM piezas p
         JOIN proyecto_piezas pp ON pp.pieza_id = p.id
         WHERE pp.proyecto_id = ?
         ORDER BY p.id ASC`,
      )
      .all(id) as PiezaJoinedRow[];
    const piezas: Pieza[] = rows.map((row) => ({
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
    }));
    return c.json(piezas);
  })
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

    let raw: string;
    let furnitureName: string;
    let analysisNotes: string;
    let unsupported: UnsupportedPiece[];
    let pieces: Parameters<typeof persistAnalysis>[4];
    try {
      const { raw: r, data } = await analyzeImage(imagePath, imagen.extension);
      raw = r;
      furnitureName = data.furniture_name;
      analysisNotes = data.analysis_notes;
      unsupported = data.unsupported_pieces;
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

    const { piezaIds } = persistAnalysis(proyectoId, furnitureName, analysisNotes, raw, pieces);

    const piezas: Pieza[] = piezaIds.map((id) => {
      const row = db.prepare("SELECT * FROM piezas WHERE id = ?").get(id) as PiezaRow | undefined;
      if (!row) throw new Error("pieza desaparecida tras inserción");
      const link = db
        .prepare("SELECT cantidad FROM proyecto_piezas WHERE proyecto_id = ? AND pieza_id = ?")
        .get(proyectoId, id) as { cantidad: number };
      return {
        id: row.id,
        proyecto_id: proyectoId,
        cantidad: link.cantidad,
        nombre: row.nombre,
        ancho: row.ancho,
        alto: row.alto,
        grosor: row.grosor,
        radio: row.radio,
        material: row.material,
        precio: row.precio,
        features: row.features ? JSON.parse(row.features) : [],
        shape: row.radio > 0 ? "cylinder" : "box",
      };
    });

    return c.json({
      proyecto_id: proyectoId,
      analysis_notes: analysisNotes,
      furniture_name: furnitureName,
      piezas,
      unsupported_pieces: unsupported,
    });
  });
