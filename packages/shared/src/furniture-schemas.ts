import * as z from "zod";

const facePos = z.object({ x: z.number().default(0), z: z.number().default(0) }).passthrough();

const EDGE_GROUPS = ["all", "long_edges", "short_edges", "top_edges", "bottom_edges"] as const;
const FACES = ["top", "bottom", "front", "back", "left", "right"] as const;
const AXES = ["length", "width", "height"] as const;

const edgeSchema = z.enum(EDGE_GROUPS).catch("all");
const faceSchema = z.enum(FACES).catch("top");
const axisSchema = z.enum(AXES).catch("length");

const featureFilletSchema = z
  .object({
    type: z.literal("fillet"),
    edges: edgeSchema.default("all"),
    radius: z.number().default(0),
  })
  .passthrough();
const featureChamferSchema = z
  .object({
    type: z.literal("chamfer"),
    edges: edgeSchema.default("all"),
    size: z.number().default(0),
  })
  .passthrough();
const featureHoleSchema = z
  .object({
    type: z.literal("hole"),
    subtype: z.enum(["through", "blind"]).catch("through").default("through"),
    face: faceSchema.default("top"),
    diameter: z.number().default(0),
    depth: z.number().default(0),
    positions: z.array(facePos).default([]),
  })
  .passthrough();
const featureAngleCutSchema = z
  .object({
    type: z.literal("angle_cut"),
    face: faceSchema.default("top"),
    tilts: z
      .array(
        z
          .object({
            axis: axisSchema.default("length"),
            angle: z.number().default(0),
            high_side: z.enum(["min", "max"]).catch("min").default("min"),
          })
          .passthrough(),
      )
      .default([]),
  })
  .passthrough();

export const featureSchema = z.discriminatedUnion("type", [
  featureFilletSchema,
  featureChamferSchema,
  featureHoleSchema,
  featureAngleCutSchema,
]);
export type Feature = z.infer<typeof featureSchema>;

const dimensionsSchema = z
  .object({
    length: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    radius: z.number().optional(),
  })
  .passthrough()
  .transform((d) => ({
    length: d.length ?? 0,
    width: d.width ?? 0,
    height: d.height ?? 0,
    radius: d.radius ?? 0,
  }));

export const pieceSchema = z
  .object({
    piece_id: z.string(),
    name: z.string(),
    type: z.literal("simple"),
    shape: z.enum(["box", "cylinder"]).catch("box"),
    dimensions: dimensionsSchema,
    features: z
      .array(z.unknown())
      .default([])
      .transform((arr) =>
        arr
          .map((raw) => {
            const ok = featureSchema.safeParse(raw);
            return ok.success ? ok.data : null;
          })
          .filter((f): f is Feature => f !== null),
      ),
    material: z.string().default("pino"),
    quantity: z.number().int().positive().catch(1).default(1),
  })
  .passthrough();
export type GeminiPiece = z.infer<typeof pieceSchema>;

export const unsupportedPieceSchema = z
  .object({
    name: z.string().default(""),
    quantity: z.number().int().default(1),
    description: z.string().default(""),
  })
  .passthrough();
export type UnsupportedPiece = z.infer<typeof unsupportedPieceSchema>;

export const hardwareItemSchema = z
  .object({
    piece_id: z.string(),
    name: z.string(),
    quantity: z.number().int().positive(),
    description: z.string().optional().default(""),
  })
  .passthrough();
export type HardwareItem = z.infer<typeof hardwareItemSchema>;

export const MATERIAL_VALUES = [
  "pino",
  "roble",
  "haya",
  "nogal",
  "cerezo",
  "castano",
  "contrachapado",
  "mdf",
  "aglomerado",
  "tablero_alistonado",
] as const;

export const MATERIAL_LABELS: Record<string, string> = {
  pino: "Pino",
  roble: "Roble",
  haya: "Haya",
  nogal: "Nogal",
  cerezo: "Cerezo",
  castano: "Castaño",
  contrachapado: "Contrachapado",
  mdf: "MDF",
  aglomerado: "Aglomerado",
  tablero_alistonado: "Tablero alistonado",
};

export function materialLabel(material: string): string {
  return MATERIAL_LABELS[material] ?? material;
}

export const furnitureAnalysisSchema = z
  .object({
    furniture_id: z.string(),
    furniture_name: z.string(),
    unit: z.literal("mm").default("mm"),
    pieces: z.array(pieceSchema),
    unsupported_pieces: z.array(unsupportedPieceSchema).default([]),
    hardware: z.array(hardwareItemSchema).default([]),
    analysis_notes: z.string().default(""),
  })
  .passthrough();
export type FurnitureAnalysis = z.infer<typeof furnitureAnalysisSchema>;

export const piezaTipoEnum = z.enum(["pieza", "herraje"]);
export type PiezaTipo = z.infer<typeof piezaTipoEnum>;

export const piezaSchema = z.object({
  id: z.number().int(),
  proyecto_id: z.number().int(),
  cantidad: z.number().int(),
  nombre: z.string().nullable(),
  ancho: z.number(),
  alto: z.number(),
  grosor: z.number(),
  radio: z.number(),
  material: z.string(),
  precio: z.number(),
  features: z.array(featureSchema).default([]),
  shape: z.enum(["box", "cylinder"]).default("box"),
  tipo: piezaTipoEnum.default("pieza"),
  descripcion: z.string().nullable().default(null),
});

export const piezaPatchSchema = z.object({
  nombre: z.string().min(1).max(120).optional(),
  ancho: z.number().min(0).optional(),
  alto: z.number().min(0).optional(),
  grosor: z.number().min(0).optional(),
  radio: z.number().min(0).optional(),
  material: z.string().min(1).max(60).optional(),
  precio: z.number().min(0).optional(),
  cantidad: z.number().int().min(1).max(999).optional(),
  descripcion: z.string().max(400).nullable().optional(),
});
export type PiezaPatch = z.infer<typeof piezaPatchSchema>;

export const piezaCreateSchema = z.object({
  tipo: piezaTipoEnum,
  nombre: z.string().min(1).max(120),
  ancho: z.number().min(0).default(0),
  alto: z.number().min(0).default(0),
  grosor: z.number().min(0).default(0),
  radio: z.number().min(0).default(0),
  material: z.string().min(1).max(60).default("pino"),
  precio: z.number().min(0),
  cantidad: z.number().int().min(1).max(999).default(1),
  descripcion: z.string().max(400).nullable().default(null),
});
export type PiezaCreate = z.infer<typeof piezaCreateSchema>;
export type Pieza = z.infer<typeof piezaSchema>;

export const analizarResponseSchema = z.object({
  proyecto_id: z.number().int(),
  analysis_notes: z.string().nullable(),
  furniture_name: z.string(),
  piezas: z.array(piezaSchema),
  unsupported_pieces: z.array(unsupportedPieceSchema),
});
export type AnalizarResponse = z.infer<typeof analizarResponseSchema>;
