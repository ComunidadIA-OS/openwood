import { GoogleGenAI } from "@google/genai";

let cached: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (cached) return cached;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY no configurada. Añádela al packages/backend/.env");
  }
  cached = new GoogleGenAI({ apiKey });
  return cached;
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-pro";
}
