import * as z from "zod";

export const clienteSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  email: z.string().nullable(),
  telefono: z.string().nullable(),
  direccion: z.string().nullable(),
  created_at: z.string(),
});
export type Cliente = z.infer<typeof clienteSchema>;

export const clienteCreateSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio").max(120),
  email: z.string().email().or(z.literal("")).optional(),
  telefono: z.string().max(40).optional(),
  direccion: z.string().max(200).optional(),
});
export type ClienteCreate = z.infer<typeof clienteCreateSchema>;

export const clienteUpdateSchema = clienteCreateSchema.partial();
export type ClienteUpdate = z.infer<typeof clienteUpdateSchema>;
