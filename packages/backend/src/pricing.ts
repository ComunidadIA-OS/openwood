const MATERIAL_FACTORS: Record<string, number> = {
  pine: 1.0,
  solid_pine: 1.0,
  solid_oak: 1.7,
  oak: 1.7,
  beech: 1.3,
  walnut: 2.1,
  cherry: 1.8,
  chestnut: 1.4,
  plywood: 0.78,
  mdf: 0.55,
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
