import type { Presupuesto } from "shared/presupuesto-schemas";
import { create } from "zustand";

export type OtroConcepto = {
  visible: boolean;
  nombre: string;
  valor: number;
};

export type PresupuestoFields = {
  horasMo: number;
  tarifaMo: number;
  acabado: number;
  transporte: number;
  otro: OtroConcepto;
};

type PresupuestoState = PresupuestoFields & {
  proyectoId: number | null;
  hydrated: boolean;
  setField: <K extends keyof PresupuestoFields>(field: K, value: PresupuestoFields[K]) => void;
  setOtroNombre: (nombre: string) => void;
  setOtroValor: (valor: number) => void;
  showOtro: () => void;
  hideOtro: () => void;
  resetIfDifferent: (proyectoId: number) => void;
  hydrateFromServer: (proyectoId: number, presupuesto: Presupuesto) => void;
};

const DEFAULTS: PresupuestoFields = {
  horasMo: 8,
  tarifaMo: 25,
  acabado: 25,
  transporte: 40,
  otro: { visible: false, nombre: "", valor: 0 },
};

export const usePresupuestoStore = create<PresupuestoState>((set) => ({
  proyectoId: null,
  hydrated: false,
  ...DEFAULTS,
  setField: (field, value) => set({ [field]: value } as Partial<PresupuestoState>),
  setOtroNombre: (nombre) => set((state) => ({ otro: { ...state.otro, nombre } })),
  setOtroValor: (valor) => set((state) => ({ otro: { ...state.otro, valor } })),
  showOtro: () => set((state) => ({ otro: { ...state.otro, visible: true } })),
  hideOtro: () => set({ otro: { visible: false, nombre: "", valor: 0 } }),
  resetIfDifferent: (proyectoId) =>
    set((state) =>
      state.proyectoId === proyectoId ? {} : { proyectoId, hydrated: false, ...DEFAULTS },
    ),
  hydrateFromServer: (proyectoId, presupuesto) =>
    set((state) => {
      if (state.proyectoId !== proyectoId || state.hydrated) return {};
      const nombre = presupuesto.otro_nombre ?? "";
      return {
        hydrated: true,
        horasMo: presupuesto.horas_mo,
        tarifaMo: presupuesto.tarifa_mo,
        acabado: presupuesto.acabado,
        transporte: presupuesto.transporte,
        otro: {
          visible: nombre.trim() !== "",
          nombre,
          valor: presupuesto.otro_valor,
        },
      };
    }),
}));
