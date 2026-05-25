import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Proyecto, ProyectoCreate } from "shared/proyecto-schemas";

import { api } from "@/api";

const LIST_KEY = ["proyectos"] as const;
const detailKey = (id: number) => ["proyectos", id] as const;

export function useProyectos() {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: async (): Promise<Proyecto[]> => {
      const res = await api.proyectos.$get();
      if (!res.ok) throw new Error("Error al cargar proyectos");
      return res.json();
    },
  });
}

export function useProyecto(id: number | undefined) {
  return useQuery({
    queryKey: id ? detailKey(id) : ["proyectos", "_"],
    enabled: typeof id === "number" && id > 0,
    queryFn: async (): Promise<Proyecto> => {
      const res = await api.proyectos[":id"].$get({ param: { id: String(id) } });
      if (!res.ok) throw new Error("Error al cargar proyecto");
      return res.json();
    },
  });
}

export function useCreateProyecto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: ProyectoCreate): Promise<Proyecto> => {
      const res = await api.proyectos.$post({ json: body });
      if (!res.ok) throw new Error("Error al crear proyecto");
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

export function useDeleteProyecto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await api.proyectos[":id"].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error("Error al eliminar proyecto");
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: LIST_KEY }),
  });
}
