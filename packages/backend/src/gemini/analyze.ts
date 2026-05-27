import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { furnitureAnalysisSchema, type FurnitureAnalysis } from "shared/furniture-schemas";

import { getGeminiClient, getGeminiModel } from "./client.js";

const PROMPT_PATH = fileURLToPath(new URL("./furniture_analysis_prompt.md", import.meta.url));

let cachedPrompt: string | null = null;
async function loadPrompt(): Promise<string> {
  if (cachedPrompt) return cachedPrompt;
  cachedPrompt = await readFile(PROMPT_PATH, "utf-8");
  return cachedPrompt;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const FACE_ENUM = ["top", "bottom", "front", "back", "left", "right"];
const EDGE_ENUM = ["all", "long_edges", "short_edges", "top_edges", "bottom_edges"];
const AXIS_ENUM = ["length", "width", "height"];
const MATERIAL_ENUM = [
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
];

const FEATURE_FILLET_SCHEMA = {
  type: "object",
  required: ["type", "edges", "radius"],
  properties: {
    type: { type: "string", enum: ["fillet"] },
    edges: { type: "string", enum: EDGE_ENUM },
    radius: { type: "number" },
  },
} as const;

const FEATURE_CHAMFER_SCHEMA = {
  type: "object",
  required: ["type", "edges", "size"],
  properties: {
    type: { type: "string", enum: ["chamfer"] },
    edges: { type: "string", enum: EDGE_ENUM },
    size: { type: "number" },
  },
} as const;

const FEATURE_HOLE_SCHEMA = {
  type: "object",
  required: ["type", "subtype", "face", "diameter", "depth", "positions"],
  properties: {
    type: { type: "string", enum: ["hole"] },
    subtype: { type: "string", enum: ["through", "blind"] },
    face: { type: "string", enum: FACE_ENUM },
    diameter: { type: "number" },
    depth: { type: "number" },
    positions: {
      type: "array",
      items: {
        type: "object",
        required: ["x", "z"],
        properties: {
          x: { type: "number" },
          z: { type: "number" },
        },
      },
    },
  },
} as const;

const FEATURE_ANGLE_CUT_SCHEMA = {
  type: "object",
  required: ["type", "face", "tilts"],
  properties: {
    type: { type: "string", enum: ["angle_cut"] },
    face: { type: "string", enum: FACE_ENUM },
    tilts: {
      type: "array",
      items: {
        type: "object",
        required: ["axis", "angle", "high_side"],
        properties: {
          axis: { type: "string", enum: AXIS_ENUM },
          angle: { type: "number" },
          high_side: { type: "string", enum: ["min", "max"] },
        },
      },
    },
  },
} as const;

const FEATURE_SCHEMA = {
  anyOf: [
    FEATURE_FILLET_SCHEMA,
    FEATURE_CHAMFER_SCHEMA,
    FEATURE_HOLE_SCHEMA,
    FEATURE_ANGLE_CUT_SCHEMA,
  ],
} as const;

const RESPONSE_SCHEMA = {
  type: "object",
  required: ["furniture_id", "furniture_name", "unit", "pieces"],
  properties: {
    furniture_id: { type: "string" },
    furniture_name: { type: "string" },
    unit: { type: "string", enum: ["mm"] },
    analysis_notes: { type: "string" },
    pieces: {
      type: "array",
      items: {
        type: "object",
        required: ["piece_id", "name", "type", "shape", "dimensions", "material", "quantity"],
        properties: {
          piece_id: { type: "string" },
          name: { type: "string" },
          type: { type: "string", enum: ["simple"] },
          shape: { type: "string", enum: ["box", "cylinder"] },
          material: { type: "string", enum: MATERIAL_ENUM },
          quantity: { type: "integer" },
          dimensions: {
            type: "object",
            required: ["height"],
            properties: {
              length: { type: "number" },
              width: { type: "number" },
              height: { type: "number" },
              radius: { type: "number" },
            },
          },
          features: {
            type: "array",
            items: FEATURE_SCHEMA,
          },
        },
      },
    },
    unsupported_pieces: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "quantity", "description"],
        properties: {
          name: { type: "string" },
          quantity: { type: "integer" },
          description: { type: "string" },
        },
      },
    },
    hardware: {
      type: "array",
      items: {
        type: "object",
        required: ["piece_id", "name", "quantity"],
        properties: {
          piece_id: { type: "string" },
          name: { type: "string" },
          quantity: { type: "integer" },
          description: { type: "string" },
        },
      },
    },
  },
} as const;

export async function analyzeImage(
  imagePath: string,
  extension: string,
  apiKey?: string,
): Promise<{ raw: string; data: FurnitureAnalysis }> {
  const mime = MIME_BY_EXT[extension.toLowerCase()];
  if (!mime) throw new Error(`Extensión no soportada: ${extension}`);

  const [prompt, imageBytes] = await Promise.all([loadPrompt(), readFile(imagePath)]);

  const client = getGeminiClient(apiKey);
  const model = getGeminiModel();
  const supportsThinking = /gemini-2\.5/i.test(model);
  const config: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema: RESPONSE_SCHEMA as unknown as object,
    maxOutputTokens: 65536,
    temperature: 0,
  };
  if (supportsThinking) {
    config.thinkingConfig = { thinkingBudget: 2048 };
  }
  const response = await client.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: mime, data: imageBytes.toString("base64") } },
          { text: prompt },
        ],
      },
    ],
    config,
  });

  const text = response.text ?? "";
  if (!text.trim()) throw new Error("Gemini devolvió una respuesta vacía");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      try {
        parsed = JSON.parse(text.slice(start, end + 1));
      } catch {
        const finishReason =
          (response as unknown as { candidates?: Array<{ finishReason?: string }> }).candidates?.[0]
            ?.finishReason ?? "UNKNOWN";
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(
          `JSON de Gemini inválido (finishReason=${finishReason}, ${text.length} chars): ${msg}`,
        );
      }
    } else {
      throw new Error("La respuesta de Gemini no contiene un objeto JSON");
    }
  }

  const data = furnitureAnalysisSchema.parse(parsed);
  return { raw: text, data };
}
