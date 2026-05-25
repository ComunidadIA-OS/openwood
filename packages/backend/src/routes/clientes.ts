import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { clienteCreateSchema, clienteUpdateSchema, type Cliente } from "shared/cliente-schemas";
import * as z from "zod";

import { db } from "../db/client.js";

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

function findCliente(id: number): Cliente | undefined {
  return db.prepare("SELECT * FROM clientes WHERE id = ?").get(id) as Cliente | undefined;
}

export const clientesRoutes = new Hono()
  .get("/", (c) => {
    const rows = db
      .prepare("SELECT * FROM clientes ORDER BY created_at DESC, id DESC")
      .all() as Cliente[];
    return c.json(rows);
  })
  .post("/", zValidator("json", clienteCreateSchema), (c) => {
    const body = c.req.valid("json");
    const result = db
      .prepare(
        `INSERT INTO clientes (nombre, email, telefono, direccion)
         VALUES (@nombre, @email, @telefono, @direccion)`,
      )
      .run({
        nombre: body.nombre,
        email: body.email || null,
        telefono: body.telefono || null,
        direccion: body.direccion || null,
      });
    const created = findCliente(Number(result.lastInsertRowid));
    return c.json(created, 201);
  })
  .get("/:id", zValidator("param", idParamSchema), (c) => {
    const { id } = c.req.valid("param");
    const cliente = findCliente(id);
    if (!cliente) throw new HTTPException(404, { message: "Cliente no encontrado" });
    return c.json(cliente);
  })
  .patch(
    "/:id",
    zValidator("param", idParamSchema),
    zValidator("json", clienteUpdateSchema),
    (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const cliente = findCliente(id);
      if (!cliente) throw new HTTPException(404, { message: "Cliente no encontrado" });
      const next: Cliente = {
        ...cliente,
        nombre: body.nombre ?? cliente.nombre,
        email: body.email !== undefined ? body.email || null : cliente.email,
        telefono: body.telefono !== undefined ? body.telefono || null : cliente.telefono,
        direccion: body.direccion !== undefined ? body.direccion || null : cliente.direccion,
      };
      db.prepare(
        `UPDATE clientes
         SET nombre = @nombre, email = @email, telefono = @telefono, direccion = @direccion
         WHERE id = @id`,
      ).run(next);
      return c.json(next);
    },
  )
  .delete("/:id", zValidator("param", idParamSchema), (c) => {
    const { id } = c.req.valid("param");
    const result = db.prepare("DELETE FROM clientes WHERE id = ?").run(id);
    if (result.changes === 0) throw new HTTPException(404, { message: "Cliente no encontrado" });
    return c.json({ ok: true });
  });
