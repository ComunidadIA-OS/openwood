import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalizarResponse, Pieza, PiezaCreate, PiezaPatch } from "shared/furniture-schemas";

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

export function useCreatePieza(proyectoId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: PiezaCreate): Promise<Pieza> => {
      const res = await api.proyectos[":id"].piezas.$post({
        param: { id: String(proyectoId) },
        json: data,
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error al añadir la pieza");
      }
      return (await res.json()) as Pieza;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: piezasKey(proyectoId) }),
  });
}

export function useUpdatePieza(proyectoId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ piezaId, patch }: { piezaId: number; patch: PiezaPatch }): Promise<Pieza> => {
      const res = await api.proyectos[":id"].piezas[":piezaId"].$patch({
        param: { id: String(proyectoId), piezaId: String(piezaId) },
        json: patch,
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error al actualizar la pieza");
      }
      return (await res.json()) as Pieza;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: piezasKey(proyectoId) }),
  });
}

export function useDeletePieza(proyectoId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (piezaId: number): Promise<void> => {
      const res = await api.proyectos[":id"].piezas[":piezaId"].$delete({
        param: { id: String(proyectoId), piezaId: String(piezaId) },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error al eliminar la pieza");
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: piezasKey(proyectoId) }),
  });
}

export type ChatMessage = { role: "user" | "assistant"; content: string };

export function useChat(proyectoId: number) {
  return useMutation({
    mutationFn: async ({
      question,
      history,
    }: {
      question: string;
      history: ChatMessage[];
    }): Promise<string> => {
      const res = await api.proyectos[":id"].chat.$post({
        param: { id: String(proyectoId) },
        json: { question, history },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error en el asistente");
      }
      const data = (await res.json()) as { reply: string };
      return data.reply;
    },
  });
}
