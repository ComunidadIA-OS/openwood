const MATERIAL_FACTORS: Record<string, number> = {
  pino: 1.0,
  roble: 1.7,
  haya: 1.3,
  nogal: 2.1,
  cerezo: 1.8,
  castano: 1.4,
  contrachapado: 0.78,
  mdf: 0.55,
  aglomerado: 0.45,
  tablero_alistonado: 1.1,
  pine: 1.0,
  solid_pine: 1.0,
  solid_oak: 1.7,
  oak: 1.7,
  beech: 1.3,
  walnut: 2.1,
  cherry: 1.8,
  chestnut: 1.4,
  plywood: 0.78,
  particle_board: 0.45,
  steel: 0.6,
  galvanized_steel: 0.65,
  unknown: 1.0,
};

const BASE_RATE_EUR_PER_CM3 = 0.004;

export function materialFactor(material: string): number {
  const key = material.toLowerCase().trim();
  return MATERIAL_FACTORS[key] ?? 1.0;
}

export function priceForBox(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
  material: string,
): number {
  const volumeCm3 = (lengthMm * widthMm * heightMm) / 1000;
  const price = volumeCm3 * BASE_RATE_EUR_PER_CM3 * materialFactor(material);
  return Math.max(0.5, Math.round(price * 100) / 100);
}

export function priceForCylinder(radiusMm: number, heightMm: number, material: string): number {
  const volumeCm3 = (Math.PI * radiusMm * radiusMm * heightMm) / 1000;
  const price = volumeCm3 * BASE_RATE_EUR_PER_CM3 * materialFactor(material);
  return Math.max(0.5, Math.round(price * 100) / 100);
}

const HARDWARE_DEFAULT_UNIT_PRICE_EUR = 1.5;

const HARDWARE_KEYWORD_PRICES: Array<{ test: RegExp; price: number }> = [
  { test: /\b(tornillo|clavo|grapa|brad)\b/i, price: 0.1 },
  { test: /\b(escuadra|refuerzo)\b/i, price: 1.2 },
  { test: /\b(bisagra)\b/i, price: 3.5 },
  { test: /\b(pomo|tirador)\b/i, price: 4.0 },
  { test: /\b(cerradura)\b/i, price: 8.0 },
];

export function priceForHardware(name: string, quantity: number): number {
  const match = HARDWARE_KEYWORD_PRICES.find(({ test }) => test.test(name));
  const unit = match ? match.price : HARDWARE_DEFAULT_UNIT_PRICE_EUR;
  const total = unit * Math.max(1, quantity);
  return Math.max(0.1, Math.round(total * 100) / 100);
}

export function unitPriceForHardware(name: string): number {
  const match = HARDWARE_KEYWORD_PRICES.find(({ test }) => test.test(name));
  return match ? match.price : HARDWARE_DEFAULT_UNIT_PRICE_EUR;
}
