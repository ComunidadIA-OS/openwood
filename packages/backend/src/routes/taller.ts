import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { type Taller, tallerInputSchema } from "shared/taller-schemas";

import { db } from "../db/client.js";

type TallerRow = {
  nombre_personal: string;
  nombre_empresa: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  logo: string | null;
  created_at: string;
  updated_at: string;
};

function rowToTaller(row: TallerRow): Taller {
  return {
    nombre_personal: row.nombre_personal,
    nombre_empresa: row.nombre_empresa,
    telefono: row.telefono ?? "",
    email: row.email ?? "",
    direccion: row.direccion ?? "",
    logo: row.logo ?? "",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export const tallerRoutes = new Hono()
  .get("/", (c) => {
    const row = db
      .prepare(
        `SELECT nombre_personal, nombre_empresa, telefono, email, direccion, logo,
                created_at, updated_at
         FROM taller WHERE id = 1`,
      )
      .get() as TallerRow | undefined;
    if (!row) throw new HTTPException(404, { message: "Sin perfil de taller" });
    return c.json(rowToTaller(row));
  })
  .put("/", zValidator("json", tallerInputSchema), (c) => {
    const data = c.req.valid("json");
    const now = new Date().toISOString();
    const existing = db.prepare("SELECT id FROM taller WHERE id = 1").get();
    if (existing) {
      db.prepare(
        `UPDATE taller
         SET nombre_personal = @nombre_personal,
             nombre_empresa  = @nombre_empresa,
             telefono        = @telefono,
             email           = @email,
             direccion       = @direccion,
             logo            = @logo,
             updated_at      = @updated_at
         WHERE id = 1`,
      ).run({ ...data, updated_at: now });
    } else {
      db.prepare(
        `INSERT INTO taller (id, nombre_personal, nombre_empresa, telefono, email,
                              direccion, logo, created_at, updated_at)
         VALUES (1, @nombre_personal, @nombre_empresa, @telefono, @email,
                 @direccion, @logo, @now, @now)`,
      ).run({ ...data, now });
    }
    const row = db
      .prepare(
        `SELECT nombre_personal, nombre_empresa, telefono, email, direccion, logo,
                created_at, updated_at
         FROM taller WHERE id = 1`,
      )
      .get() as TallerRow;
    return c.json(rowToTaller(row));
  });
