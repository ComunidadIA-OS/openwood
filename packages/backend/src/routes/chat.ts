import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { materialLabel } from "shared/furniture-schemas";
import * as z from "zod";

import { db } from "../db/client.js";
import { getGeminiClient } from "../gemini/client.js";

const paramSchema = z.object({ id: z.coerce.number().int().positive() });

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

const chatBodySchema = z.object({
  question: z.string().min(1).max(2000),
  history: z.array(messageSchema).max(20).default([]),
});

type PiezaCtxRow = {
  id: number;
  nombre: string | null;
  ancho: number;
  alto: number;
  grosor: number;
  radio: number;
  material: string;
  precio: number;
  cantidad: number;
  tipo: string | null;
  descripcion: string | null;
};

const SYSTEM_PROMPT = `Eres el "Asistente OpenWood", un experto en carpintería que ayuda a un carpintero de un taller pequeño en España.

REGLAS ABSOLUTAS:
1. Responde SIEMPRE en castellano, tono cercano y directo, como un compañero de taller.
2. Tus respuestas DEBEN ser cortas: 2-4 frases. Nunca listas de viñetas largas. Sin markdown rico (negritas, títulos, tablas, código).
3. **NO EDITAS ni propones cambiar las piezas del proyecto**: solo aconsejas, sugieres equivalencias y resuelves dudas técnicas (materiales, herrajes, técnicas, tornillería, acabados, uniones, herramientas...). Si el usuario te pide "cambia X" o "actualiza Y", recuérdale amablemente que él debe pulsar el botón "Editar" en la lista.
4. Cuando puedas, referencia las piezas o herrajes del proyecto por su nombre para que la respuesta sea contextual.
5. Si la pregunta no es de carpintería, redirige educadamente al ámbito.

Te paso a continuación el contexto del proyecto actual (piezas + herrajes detectados por la IA y editados por el carpintero).`;

function buildContext(proyectoId: number): string {
  const proyectoRow = db
    .prepare("SELECT nombre, analysis_notes FROM proyecto WHERE id = ?")
    .get(proyectoId) as { nombre: string | null; analysis_notes: string | null } | undefined;
  if (!proyectoRow) throw new HTTPException(404, { message: "Proyecto no encontrado" });

  const rows = db
    .prepare(
      `SELECT p.id, p.nombre, p.ancho, p.alto, p.grosor, p.radio, p.material, p.precio, p.tipo, p.descripcion, pp.cantidad
       FROM piezas p
       JOIN proyecto_piezas pp ON pp.pieza_id = p.id
       WHERE pp.proyecto_id = ?
       ORDER BY (CASE WHEN p.tipo = 'herraje' THEN 1 ELSE 0 END), p.id ASC`,
    )
    .all(proyectoId) as PiezaCtxRow[];

  const piezas = rows.filter((r) => r.tipo !== "herraje");
  const herrajes = rows.filter((r) => r.tipo === "herraje");

  const piezasTxt = piezas.length
    ? piezas
        .map((p) => {
          const dim =
            p.radio > 0
              ? `Ø${(p.radio * 2).toFixed(0)}×${p.alto.toFixed(0)} mm`
              : `${p.ancho.toFixed(0)}×${p.grosor.toFixed(0)}×${p.alto.toFixed(0)} mm`;
          return `- ${p.nombre ?? "(sin nombre)"} · ${dim} · ${materialLabel(p.material)} · x${p.cantidad}`;
        })
        .join("\n")
    : "(sin piezas)";

  const herrajesTxt = herrajes.length
    ? herrajes
        .map(
          (h) =>
            `- ${h.nombre ?? "(sin nombre)"} · x${h.cantidad}${h.descripcion ? ` · ${h.descripcion}` : ""}`,
        )
        .join("\n")
    : "(sin herrajes)";

  return `Proyecto: ${proyectoRow.nombre ?? "(sin nombre)"}
${proyectoRow.analysis_notes ? `Notas de la IA: ${proyectoRow.analysis_notes}` : ""}

Piezas estructurales:
${piezasTxt}

Herrajes / tornillería:
${herrajesTxt}`;
}

export const chatRoutes = new Hono().post(
  "/:id/chat",
  zValidator("param", paramSchema),
  zValidator("json", chatBodySchema),
  async (c) => {
    const { id: proyectoId } = c.req.valid("param");
    const { question, history } = c.req.valid("json");

    const context = buildContext(proyectoId);
    const geminiKey = c.req.header("x-gemini-key");
    const client = getGeminiClient(geminiKey);
    const model = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";

    const turnText = [
      ...history.map((m) => `${m.role === "user" ? "Usuario" : "Asistente"}: ${m.content}`),
      `Usuario: ${question}`,
      "Asistente:",
    ].join("\n");

    try {
      const response = await client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [{ text: `${SYSTEM_PROMPT}\n\n${context}\n\n${turnText}` }],
          },
        ],
        config: {
          temperature: 0.4,
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingBudget: 0 },
        },
      });
      const text = (response.text ?? "").trim();
      if (!text) throw new Error("Respuesta vacía del asistente");
      return c.json({ reply: text });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error en el asistente";
      throw new HTTPException(502, { message });
    }
  },
);
