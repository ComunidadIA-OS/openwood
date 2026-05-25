import * as z from "zod";

const facePos = z.object({ x: z.number(), z: z.number() });

const featureFilletSchema = z.object({
  type: z.literal("fillet"),
  edges: z.enum(["all", "long_edges", "short_edges", "top_edges", "bottom_edges"]),
  radius: z.number(),
});
const featureChamferSchema = z.object({
  type: z.literal("chamfer"),
  edges: z.enum(["all", "long_edges", "short_edges", "top_edges", "bottom_edges"]),
  size: z.number(),
});
const featureHoleSchema = z.object({
  type: z.literal("hole"),
  subtype: z.enum(["through", "blind"]),
  face: z.enum(["top", "bottom", "front", "back", "left", "right"]),
  diameter: z.number(),
  depth: z.number(),
  positions: z.array(facePos),
});
const featureAngleCutSchema = z.object({
  type: z.literal("angle_cut"),
  face: z.enum(["top", "bottom", "front", "back", "left", "right"]),
  tilts: z.array(
    z.object({
      axis: z.enum(["length", "width", "height"]),
      angle: z.number(),
      high_side: z.enum(["min", "max"]),
    }),
  ),
});

export const featureSchema = z.discriminatedUnion("type", [
  featureFilletSchema,
  featureChamferSchema,
  featureHoleSchema,
  featureAngleCutSchema,
]);
export type Feature = z.infer<typeof featureSchema>;

const boxDimensions = z.object({
  length: z.number(),
  width: z.number(),
  height: z.number(),
});
const cylinderDimensions = z.object({
  radius: z.number(),
  height: z.number(),
});

export const pieceSchema = z
  .object({
    piece_id: z.string(),
    name: z.string(),
    type: z.literal("simple"),
    shape: z.enum(["box", "cylinder"]),
    dimensions: z.union([boxDimensions, cylinderDimensions]),
    features: z.array(featureSchema).default([]),
    material: z.string(),
    quantity: z.number().int().positive(),
  })
  .passthrough();
export type GeminiPiece = z.infer<typeof pieceSchema>;

export const unsupportedPieceSchema = z.object({
  name: z.string(),
  quantity: z.number().int(),
  description: z.string(),
});
export type UnsupportedPiece = z.infer<typeof unsupportedPieceSchema>;

export const furnitureAnalysisSchema = z
  .object({
    furniture_id: z.string(),
    furniture_name: z.string(),
    unit: z.literal("mm").default("mm"),
    pieces: z.array(pieceSchema),
    unsupported_pieces: z.array(unsupportedPieceSchema).default([]),
    analysis_notes: z.string().default(""),
  })
  .passthrough();
export type FurnitureAnalysis = z.infer<typeof furnitureAnalysisSchema>;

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
});
export type Pieza = z.infer<typeof piezaSchema>;

export const analizarResponseSchema = z.object({
  proyecto_id: z.number().int(),
  analysis_notes: z.string().nullable(),
  furniture_name: z.string(),
  piezas: z.array(piezaSchema),
  unsupported_pieces: z.array(unsupportedPieceSchema),
});
export type AnalizarResponse = z.infer<typeof analizarResponseSchema>;
