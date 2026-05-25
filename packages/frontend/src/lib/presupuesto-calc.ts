export type PresupuestoInputs = {
  subtotalMateriales: number;
  horasMo: number;
  tarifaMo: number;
  acabado: number;
  transporte: number;
  otro: { visible: boolean; valor: number };
};

export type PresupuestoTotales = {
  totalMo: number;
  otroValor: number;
  subtotalSinIva: number;
  iva: number;
  total: number;
};

export const IVA_RATE = 0.21;

export function calcularTotales(inputs: PresupuestoInputs): PresupuestoTotales {
  const totalMo = inputs.horasMo * inputs.tarifaMo;
  const otroValor = inputs.otro.visible ? inputs.otro.valor : 0;
  const subtotalSinIva =
    inputs.subtotalMateriales + totalMo + inputs.acabado + inputs.transporte + otroValor;
  const iva = subtotalSinIva * IVA_RATE;
  const total = subtotalSinIva + iva;
  return { totalMo, otroValor, subtotalSinIva, iva, total };
}
