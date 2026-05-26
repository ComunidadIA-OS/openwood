import { useMutation } from "@tanstack/react-query";

import { api } from "@/api";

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
