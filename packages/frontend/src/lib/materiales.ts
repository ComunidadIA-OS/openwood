import type { Pieza } from "shared/furniture-schemas";

export type Grupo = {
  count: number;
  materiales: string[];
  subtotal: number;
};

export function agruparPiezas(piezas: Pieza[]) {
  const empty = (): Grupo => ({ count: 0, materiales: [], subtotal: 0 });
  const estructurales = empty();
  const herrajes = empty();

  for (const p of piezas) {
    const grupo = p.radio > 0 ? herrajes : estructurales;
    grupo.count += p.cantidad;
    grupo.subtotal += p.precio * p.cantidad;
    if (p.material && !grupo.materiales.includes(p.material)) {
      grupo.materiales.push(p.material);
    }
  }

  return { estructurales, herrajes };
}
