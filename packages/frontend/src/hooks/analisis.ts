import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalizarResponse, Pieza } from "shared/furniture-schemas";

import { api } from "@/api";

const piezasKey = (id: number) => ["proyectos", id, "piezas"] as const;

export function usePiezas(proyectoId: number | undefined) {
  return useQuery({
    queryKey: proyectoId ? piezasKey(proyectoId) : ["proyectos", "_", "piezas"],
    enabled: typeof proyectoId === "number" && proyectoId > 0,
    queryFn: async (): Promise<Pieza[]> => {
      const res = await api.proyectos[":id"].piezas.$get({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) throw new Error("Error al cargar piezas");
      return (await res.json()) as Pieza[];
    },
  });
}

export function useAnalizar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (proyectoId: number): Promise<AnalizarResponse> => {
      const res = await api.proyectos[":id"].analizar.$post({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(err?.message ?? "Error al analizar la imagen");
      }
      return (await res.json()) as AnalizarResponse;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: piezasKey(data.proyecto_id) });
      qc.invalidateQueries({ queryKey: ["proyectos"] });
    },
  });
}
