import { create } from "zustand";
import { persist } from "zustand/middleware";

type TourState = {
  /** Si el usuario ya ha visto / saltado el tour alguna vez. Persiste. */
  completed: boolean;
  /** Si el tour está activo ahora mismo. No persiste. */
  running: boolean;
  /** Paso actual (0-indexed). */
  step: number;
  start: () => void;
  next: () => void;
  prev: () => void;
  goTo: (step: number) => void;
  finish: () => void;
};

export const useTourStore = create<TourState>()(
  persist(
    (set) => ({
      completed: false,
      running: false,
      step: 0,
      start: () => set({ running: true, step: 0 }),
      next: () => set((s) => ({ step: s.step + 1 })),
      prev: () => set((s) => ({ step: Math.max(0, s.step - 1) })),
      goTo: (step) => set({ step }),
      finish: () => set({ running: false, step: 0, completed: true }),
    }),
    {
      name: "openwood_tour",
      // Solo persistimos completed — running y step son volátiles
      partialize: (s) => ({ completed: s.completed }),
    },
  ),
);
