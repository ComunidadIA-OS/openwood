import * as z from "zod";

export const proyectoEstadoSchema = z.enum(["abierto", "cerrado"]);
export type ProyectoEstado = z.infer<typeof proyectoEstadoSchema>;

export const proyectoSchema = z.object({
  id: z.number().int(),
  cliente_id: z.number().int(),
  cliente_nombre: z.string(),
  nombre: z.string(),
  descripcion: z.string().nullable(),
  estado: proyectoEstadoSchema,
  unit: z.string(),
  analysis_notes: z.string().nullable(),
  has_imagen: z.boolean(),
  imagen_id: z.number().int().nullable(),
  has_piezas: z.boolean(),
  created_at: z.string(),
});
export type Proyecto = z.infer<typeof proyectoSchema>;

export const proyectoCreateSchema = z.object({
  cliente_id: z.number().int().positive(),
  nombre: z.string().min(1, "El nombre es obligatorio").max(160),
  descripcion: z.string().max(2000).optional(),
});
export type ProyectoCreate = z.infer<typeof proyectoCreateSchema>;
