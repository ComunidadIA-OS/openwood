import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Cliente, ClienteCreate, ClienteUpdate } from "shared/cliente-schemas";

import { api } from "@/api";

const QUERY_KEY = ["clientes"] as const;

export function useClientes() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<Cliente[]> => {
      const res = await api.clientes.$get();
      if (!res.ok) throw new Error("Error al cargar clientes");
      return res.json();
    },
  });
}

export function useCreateCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: ClienteCreate): Promise<Cliente> => {
      const res = await api.clientes.$post({ json: body });
      if (!res.ok) throw new Error("Error al crear cliente");
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

export function useUpdateCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: ClienteUpdate }): Promise<Cliente> => {
      const res = await api.clientes[":id"].$patch({
        param: { id: String(id) },
        json: data,
      });
      if (!res.ok) throw new Error("Error al actualizar cliente");
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}

export function useDeleteCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await api.clientes[":id"].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error("Error al eliminar cliente");
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}
