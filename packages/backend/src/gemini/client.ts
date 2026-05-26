import { GoogleGenAI } from "@google/genai";

let envCached: GoogleGenAI | null = null;

export function getGeminiClient(apiKey?: string): GoogleGenAI {
  if (apiKey) return new GoogleGenAI({ apiKey });
  if (envCached) return envCached;
  const envKey = process.env.GEMINI_API_KEY;
  if (!envKey) {
    throw new Error("GEMINI_API_KEY no configurada. Añádela al packages/backend/.env o configúrala en la aplicación");
  }
  envCached = new GoogleGenAI({ apiKey: envKey });
  return envCached;
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-pro";
}
