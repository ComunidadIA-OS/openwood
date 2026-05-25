import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Presupuesto, PresupuestoSave } from "shared/presupuesto-schemas";

import { api } from "@/api";

const detailKey = (proyectoId: number) => ["presupuesto", proyectoId] as const;

export function usePresupuesto(proyectoId: number | undefined) {
  return useQuery({
    queryKey: proyectoId ? detailKey(proyectoId) : ["presupuesto", "_"],
    enabled: typeof proyectoId === "number" && proyectoId > 0,
    queryFn: async (): Promise<Presupuesto | null> => {
      const res = await api.proyectos[":id"].presupuesto.$get({
        param: { id: String(proyectoId) },
      });
      if (!res.ok) throw new Error("Error al cargar presupuesto");
      return res.json();
    },
  });
}

export function useSavePresupuesto(proyectoId: number | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: PresupuestoSave): Promise<Presupuesto> => {
      if (!proyectoId) throw new Error("Proyecto no especificado");
      const res = await api.proyectos[":id"].presupuesto.$post({
        param: { id: String(proyectoId) },
        json: body,
      });
      if (!res.ok) throw new Error("Error al guardar presupuesto");
      return (await res.json()) as Presupuesto;
    },
    onSuccess: () => {
      if (proyectoId) {
        qc.invalidateQueries({ queryKey: detailKey(proyectoId) });
      }
      qc.invalidateQueries({ queryKey: ["proyectos"] });
    },
  });
}
