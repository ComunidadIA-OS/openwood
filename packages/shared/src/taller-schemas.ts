import * as z from "zod";

export const tallerSchema = z.object({
  nombre_personal: z.string().min(1).max(120),
  nombre_empresa: z.string().min(1).max(120),
  telefono: z.string().max(40).default(""),
  email: z.string().max(120).default(""),
  direccion: z.string().max(240).default(""),
  logo: z.string().max(2_000_000).default(""),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});
export type Taller = z.infer<typeof tallerSchema>;

export const tallerInputSchema = tallerSchema.pick({
  nombre_personal: true,
  nombre_empresa: true,
  telefono: true,
  email: true,
  direccion: true,
  logo: true,
});
export type TallerInput = z.infer<typeof tallerInputSchema>;
