import * as z from "zod";

export const presupuestoEstadoSchema = z.enum(["borrador", "enviado", "aceptado", "rechazado"]);
export type PresupuestoEstado = z.infer<typeof presupuestoEstadoSchema>;

export const presupuestoSchema = z.object({
  id: z.number().int(),
  cliente_id: z.number().int(),
  proyecto_id: z.number().int(),
  total: z.number(),
  estado: presupuestoEstadoSchema,
  horas_mo: z.number(),
  tarifa_mo: z.number(),
  acabado: z.number(),
  transporte: z.number(),
  otro_nombre: z.string().nullable(),
  otro_valor: z.number(),
  created_at: z.string(),
});
export type Presupuesto = z.infer<typeof presupuestoSchema>;

export const presupuestoSaveSchema = z.object({
  horas_mo: z.number().min(0),
  tarifa_mo: z.number().min(0),
  acabado: z.number().min(0),
  transporte: z.number().min(0),
  otro_nombre: z.string().nullable(),
  otro_valor: z.number().min(0),
});
export type PresupuestoSave = z.infer<typeof presupuestoSaveSchema>;
