import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { proyectoCreateSchema, type Proyecto } from "shared/proyecto-schemas";
import * as z from "zod";

import { db } from "../db/client.js";

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

type ProyectoRow = {
  id: number;
  cliente_id: number;
  cliente_nombre: string;
  nombre: string;
  descripcion: string | null;
  estado: "abierto" | "cerrado";
  unit: string;
  analysis_notes: string | null;
  has_imagen: number;
  imagen_id: number | null;
  has_piezas: number;
  created_at: string;
};

function rowToProyecto(row: ProyectoRow): Proyecto {
  return {
    id: row.id,
    cliente_id: row.cliente_id,
    cliente_nombre: row.cliente_nombre,
    nombre: row.nombre,
    descripcion: row.descripcion,
    estado: row.estado,
    unit: row.unit,
    analysis_notes: row.analysis_notes,
    has_imagen: row.has_imagen > 0,
    imagen_id: row.imagen_id,
    has_piezas: row.has_piezas > 0,
    created_at: row.created_at,
  };
}

const SELECT_PROYECTO = `
  SELECT
    p.id, p.cliente_id, c.nombre AS cliente_nombre,
    p.nombre, p.descripcion, p.estado, p.unit, p.analysis_notes, p.created_at,
    (SELECT COUNT(*) FROM imagen i WHERE i.proyecto_id = p.id)            AS has_imagen,
    (SELECT i.id FROM imagen i WHERE i.proyecto_id = p.id
       ORDER BY i.id DESC LIMIT 1)                                        AS imagen_id,
    (SELECT COUNT(*) FROM proyecto_piezas pp WHERE pp.proyecto_id = p.id) AS has_piezas
  FROM proyecto p
  JOIN clientes c ON c.id = p.cliente_id
`;

export const proyectosRoutes = new Hono()
  .get("/", (c) => {
    const rows = db
      .prepare(`${SELECT_PROYECTO} ORDER BY p.created_at DESC, p.id DESC`)
      .all() as ProyectoRow[];
    return c.json(rows.map(rowToProyecto));
  })
  .post("/", zValidator("json", proyectoCreateSchema), (c) => {
    const body = c.req.valid("json");
    const cliente = db.prepare("SELECT id FROM clientes WHERE id = ?").get(body.cliente_id);
    if (!cliente) throw new HTTPException(400, { message: "Cliente no encontrado" });
    const result = db
      .prepare(
        `INSERT INTO proyecto (cliente_id, nombre, descripcion)
         VALUES (@cliente_id, @nombre, @descripcion)`,
      )
      .run({
        cliente_id: body.cliente_id,
        nombre: body.nombre,
        descripcion: body.descripcion || null,
      });
    const created = db
      .prepare(`${SELECT_PROYECTO} WHERE p.id = ?`)
      .get(Number(result.lastInsertRowid)) as ProyectoRow;
    return c.json(rowToProyecto(created), 201);
  })
  .get("/:id", zValidator("param", idParamSchema), (c) => {
    const { id } = c.req.valid("param");
    const row = db.prepare(`${SELECT_PROYECTO} WHERE p.id = ?`).get(id) as ProyectoRow | undefined;
    if (!row) throw new HTTPException(404, { message: "Proyecto no encontrado" });
    return c.json(rowToProyecto(row));
  })
  .delete("/:id", zValidator("param", idParamSchema), (c) => {
    const { id } = c.req.valid("param");
    const result = db.prepare("DELETE FROM proyecto WHERE id = ?").run(id);
    if (result.changes === 0) throw new HTTPException(404, { message: "Proyecto no encontrado" });
    return c.json({ ok: true });
  });
