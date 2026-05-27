import { useMutation, useQuery } from "@tanstack/react-query";

import { api } from "@/api";

export type PlanosProgress =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "piece"; current: number; total: number; name: string }
  | { phase: "done" }
  | { phase: "error"; message: string };

export function usePlanosProgress(proyectoId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["planos-progress", proyectoId],
    queryFn: async (): Promise<PlanosProgress> => {
      const res = await api.proyectos[":id"].planos.progress.$get({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) return { phase: "idle" };
      return (await res.json()) as PlanosProgress;
    },
    enabled,
    refetchInterval: enabled ? 400 : false,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
}

export function useGenerarPlanos(proyectoId: number) {
  return useMutation({
    mutationFn: async (): Promise<{ pdf_url: string }> => {
      const res = await api.proyectos[":id"].planos.$post({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error generando planos");
      }
      return (await res.json()) as { pdf_url: string };
    },
  });
}

export type GlbMap = {
  piezas: Array<{ pieza_id: number; piece_id: string; glb_url: string | null }>;
};

export function useGenerarGlbs(proyectoId: number) {
  return useMutation({
    mutationFn: async (): Promise<GlbMap> => {
      const res = await api.proyectos[":id"].glbs.$post({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error generando GLBs");
      }
      return (await res.json()) as GlbMap;
    },
  });
}

export function glbUrlForPieza(proyectoId: number, piezaId: number): string {
  return `/api/proyectos/${proyectoId}/glbs/${piezaId}/file`;
}
