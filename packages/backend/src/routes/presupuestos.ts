import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  presupuestoSaveSchema,
  type Presupuesto,
  type PresupuestoSave,
} from "shared/presupuesto-schemas";
import * as z from "zod";

import { db } from "../db/client.js";

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

const IVA_RATE = 0.21;

type PresupuestoRow = {
  id: number;
  cliente_id: number;
  proyecto_id: number;
  total: number;
  estado: "borrador" | "enviado" | "aceptado" | "rechazado";
  horas_mo: number;
  tarifa_mo: number;
  acabado: number;
  transporte: number;
  otro_nombre: string | null;
  otro_valor: number;
  created_at: string;
};

type PiezaLinea = { id: number; precio: number; cantidad: number };

function rowToPresupuesto(row: PresupuestoRow): Presupuesto {
  return {
    id: row.id,
    cliente_id: row.cliente_id,
    proyecto_id: row.proyecto_id,
    total: row.total,
    estado: row.estado,
    horas_mo: row.horas_mo ?? 0,
    tarifa_mo: row.tarifa_mo ?? 0,
    acabado: row.acabado ?? 0,
    transporte: row.transporte ?? 0,
    otro_nombre: row.otro_nombre,
    otro_valor: row.otro_valor ?? 0,
    created_at: row.created_at,
  };
}

const SELECT_PRESUPUESTO = `
  SELECT id, cliente_id, proyecto_id, total, estado,
         horas_mo, tarifa_mo, acabado, transporte, otro_nombre, otro_valor,
         created_at
  FROM presupuesto
`;

function computeTotal(body: PresupuestoSave, piezas: PiezaLinea[]) {
  const subtotalMateriales = piezas.reduce((sum, p) => sum + p.precio * p.cantidad, 0);
  const totalMo = body.horas_mo * body.tarifa_mo;
  const otroNombreTrim = body.otro_nombre?.trim() ?? "";
  const otroValor = otroNombreTrim ? body.otro_valor : 0;
  const subtotal = subtotalMateriales + totalMo + body.acabado + body.transporte + otroValor;
  return {
    total: subtotal * (1 + IVA_RATE),
    otroNombre: otroNombreTrim || null,
    otroValor,
  };
}

type PersistArgs = {
  proyectoId: number;
  clienteId: number;
  body: PresupuestoSave;
  piezas: PiezaLinea[];
};

function persistPresupuesto(args: PersistArgs): PresupuestoRow {
  const { proyectoId, clienteId, body, piezas } = args;
  const { total, otroNombre, otroValor } = computeTotal(body, piezas);
  return db.transaction(() => {
    db.prepare("DELETE FROM presupuesto WHERE proyecto_id = ?").run(proyectoId);
    const result = db
      .prepare(
        `INSERT INTO presupuesto (
           cliente_id, proyecto_id, total, estado,
           horas_mo, tarifa_mo, acabado, transporte, otro_nombre, otro_valor
         ) VALUES (
           @cliente_id, @proyecto_id, @total, 'borrador',
           @horas_mo, @tarifa_mo, @acabado, @transporte, @otro_nombre, @otro_valor
         )`,
      )
      .run({
        cliente_id: clienteId,
        proyecto_id: proyectoId,
        total,
        horas_mo: body.horas_mo,
        tarifa_mo: body.tarifa_mo,
        acabado: body.acabado,
        transporte: body.transporte,
        otro_nombre: otroNombre,
        otro_valor: otroValor,
      });
    const presupuestoId = Number(result.lastInsertRowid);
    const insertLinea = db.prepare(
      `INSERT INTO presupuesto_piezas (presupuesto_id, pieza_id, cantidad)
       VALUES (?, ?, ?)`,
    );
    for (const pieza of piezas) {
      insertLinea.run(presupuestoId, pieza.id, pieza.cantidad);
    }
    return db.prepare(`${SELECT_PRESUPUESTO} WHERE id = ?`).get(presupuestoId) as PresupuestoRow;
  })();
}

export const presupuestosRoutes = new Hono()
  .get("/:id/presupuesto", zValidator("param", idParamSchema), (c) => {
    const { id } = c.req.valid("param");
    const row = db.prepare(`${SELECT_PRESUPUESTO} WHERE proyecto_id = ? LIMIT 1`).get(id) as
      | PresupuestoRow
      | undefined;
    return c.json<Presupuesto | null>(row ? rowToPresupuesto(row) : null);
  })
  .post(
    "/:id/presupuesto",
    zValidator("param", idParamSchema),
    zValidator("json", presupuestoSaveSchema),
    (c) => {
      const { id: proyectoId } = c.req.valid("param");
      const body = c.req.valid("json");
      const proyecto = db
        .prepare("SELECT id, cliente_id FROM proyecto WHERE id = ?")
        .get(proyectoId) as { id: number; cliente_id: number } | undefined;
      if (!proyecto) throw new HTTPException(404, { message: "Proyecto no encontrado" });
      const piezas = db
        .prepare(
          `SELECT p.id, p.precio, pp.cantidad
           FROM piezas p
           JOIN proyecto_piezas pp ON pp.pieza_id = p.id
           WHERE pp.proyecto_id = ?`,
        )
        .all(proyectoId) as PiezaLinea[];
      const created = persistPresupuesto({
        proyectoId,
        clienteId: proyecto.cliente_id,
        body,
        piezas,
      });
      return c.json(rowToPresupuesto(created), 201);
    },
  );
