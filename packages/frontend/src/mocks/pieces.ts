export type PieceKind = "piece" | "hardware";
export type PieceShape = "panel" | "cylinder" | "hardware";

export type Piece = {
  id: string;
  kind: PieceKind;
  shape: PieceShape;
  name: string;
  dimensions: string;
  material: string;
  units: number;
  unitPrice: number;
};

export const mockPieces: Piece[] = [
  {
    id: "lat-izq",
    kind: "piece",
    shape: "panel",
    name: "Lateral izquierdo",
    dimensions: "180 × 30 × 1.8 cm",
    material: "Pino macizo",
    units: 1,
    unitPrice: 36,
  },
  {
    id: "lat-der",
    kind: "piece",
    shape: "panel",
    name: "Lateral derecho",
    dimensions: "180 × 30 × 1.8 cm",
    material: "Pino macizo",
    units: 1,
    unitPrice: 36,
  },
  {
    id: "balda",
    kind: "piece",
    shape: "panel",
    name: "Balda",
    dimensions: "80 × 30 × 1.8 cm",
    material: "Pino macizo",
    units: 4,
    unitPrice: 18,
  },
  {
    id: "trasero",
    kind: "piece",
    shape: "panel",
    name: "Trasero",
    dimensions: "80 × 178 × 0.6 cm",
    material: "Contrachapado",
    units: 1,
    unitPrice: 28,
  },
  {
    id: "pata",
    kind: "piece",
    shape: "cylinder",
    name: "Pata redonda",
    dimensions: "Ø 5 × 80 cm",
    material: "Pino macizo",
    units: 4,
    unitPrice: 7.5,
  },
  {
    id: "tornillos",
    kind: "hardware",
    shape: "hardware",
    name: "Tornillos 4 × 40 mm",
    dimensions: "—",
    material: "Acero",
    units: 24,
    unitPrice: 0.15,
  },
  {
    id: "escuadras",
    kind: "hardware",
    shape: "hardware",
    name: "Escuadras de refuerzo",
    dimensions: "—",
    material: "Acero galvanizado",
    units: 8,
    unitPrice: 1.25,
  },
  {
    id: "tarugos",
    kind: "hardware",
    shape: "hardware",
    name: "Tarugos de madera Ø 8 mm",
    dimensions: "—",
    material: "Madera de haya",
    units: 16,
    unitPrice: 0.1,
  },
];

type ChatAnswer = { match: RegExp; reply: string };

export const chatAnswers: ChatAnswer[] = [
  {
    match: /(m6|m8|tornill).*(servir|valer|sustitu|cambi)|sustitu.*tornill|tornill.*sustitu/i,
    reply: `<strong>Sí, normalmente puedes sustituir M6 por M8</strong> si el agujero lo admite (o lo perforas un poco más). Cosas a tener en cuenta:
<ul class="list-disc pl-4 mt-1.5 space-y-0.5 text-xs text-muted-foreground">
  <li>El M8 es más grueso → más sujeción, menos riesgo de pasarse de apriete</li>
  <li>Si el grosor del panel es ≤ 1.5 cm, mejor no subir tanto el diámetro</li>
  <li>Para juntas vistas, el M8 quedará más visible</li>
</ul>`,
  },
  {
    match: /(contrachapado|dm|mdf).*(trasero|fondo|en lugar|sustitu|cambi|mejor)/i,
    reply: `Para un <strong>trasero de estantería</strong> ambos funcionan, pero:
<ul class="list-disc pl-4 mt-1.5 space-y-0.5 text-xs text-muted-foreground">
  <li><strong>Contrachapado</strong>: más resistente a humedad, no se hincha. Se ve la veta. Ideal si quedará visto o en zonas húmedas.</li>
  <li><strong>DM/MDF</strong>: más barato, superficie lisa para pintar. Se daña con humedad. Mejor para muebles interiores y pintados.</li>
</ul>
Para una estantería de salón cualquiera de los dos vale.`,
  },
  {
    match: /(barniz|acabado|protec).*(pino|madera)/i,
    reply: `Para <strong>pino macizo</strong> en interior tienes 3 opciones según el acabado que busques:
<ul class="list-disc pl-4 mt-1.5 space-y-0.5 text-xs text-muted-foreground">
  <li><strong>Aceite (linaza, tung)</strong>: tacto natural, fácil de retocar</li>
  <li><strong>Barniz al agua</strong>: sin olor, seca rápido, brillo medio</li>
  <li><strong>Cera</strong>: mate, sedoso, requiere mantenimiento</li>
</ul>
Si va a recibir golpes (estantería con peso), el barniz al agua de poliuretano es lo más duradero.`,
  },
  {
    match: /(haya|roble|nogal|cerezo).*(usar|sirve|sustitu|cambi|pino)/i,
    reply: `Puedes sustituir <strong>pino</strong> por otra madera maciza sin problema, pero ten en cuenta:
<ul class="list-disc pl-4 mt-1.5 space-y-0.5 text-xs text-muted-foreground">
  <li><strong>Haya / Roble</strong>: más duras y caras (×1,3-1,7 vs pino), más estables</li>
  <li><strong>Nogal / Cerezo</strong>: nobles, mucho más caras (×2)</li>
  <li>El peso final del mueble cambia bastante</li>
</ul>
Si subes de gama, actualiza también el material en la lista para que el presupuesto se recalcule.`,
  },
  {
    match: /(tarug|espiga|union)/i,
    reply: `Los <strong>tarugos de Ø 8 mm</strong> son lo más común para uniones de paneles. Consejos:
<ul class="list-disc pl-4 mt-1.5 space-y-0.5 text-xs text-muted-foreground">
  <li>Perfora 1-2 mm más profundo que la mitad del tarugo (para cola)</li>
  <li>Usa una plantilla de centrar — un mm de desvío y no encaja</li>
  <li>Cola blanca de carpintero (PVA) es suficiente</li>
</ul>`,
  },
];

export const chatFallback = `Es una buena pregunta. En este mockup mis respuestas están pre-programadas para unos cuantos temas (tornillos, materiales, acabado, herrajes). Cuando esté conectado a un LLM real, podré ayudarte con cualquier duda de carpintería 🪵`;

export function getBotReply(text: string): string {
  for (const a of chatAnswers) if (a.match.test(text)) return a.reply;
  return chatFallback;
}

export const chatSuggestions = [
  { label: "¿Tornillos M8 en vez de M6?", q: "¿Me sirven tornillos M8 si no tengo M6?" },
  { label: "Contrachapado vs DM", q: "¿Puedo usar contrachapado en lugar de DM para el trasero?" },
  { label: "¿Qué barniz para pino?", q: "¿Qué barniz va mejor para pino macizo?" },
];
