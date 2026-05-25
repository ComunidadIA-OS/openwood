import { readFile } from "node:fs/promises";
import { join } from "node:path";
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

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start)
    throw new Error("La respuesta de Gemini no contiene un objeto JSON");
  return JSON.parse(text.slice(start, end + 1));
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function analyzeImage(
  imagePath: string,
  extension: string,
): Promise<{ raw: string; data: FurnitureAnalysis }> {
  const mime = MIME_BY_EXT[extension];
  if (!mime) throw new Error(`Extensión no soportada: ${extension}`);

  const [prompt, imageBytes] = await Promise.all([loadPrompt(), readFile(imagePath)]);

  const client = getGeminiClient();
  const model = getGeminiModel();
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
  });

  const text = response.text ?? "";
  if (!text.trim()) throw new Error("Gemini devolvió una respuesta vacía");

  const json = extractJson(text);
  const data = furnitureAnalysisSchema.parse(json);
  return { raw: text, data };
}

void join;
