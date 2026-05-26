import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Taller, TallerInput } from "shared/taller-schemas";

import { api } from "@/api";
import type { Profile } from "@/stores/profile-store";
import { useProfileStore } from "@/stores/profile-store";

const tallerKey = ["taller"] as const;

export function tallerToProfile(t: Taller | null): Profile | null {
  if (!t) return null;
  return {
    userName: t.nombre_personal,
    workshopName: t.nombre_empresa,
    phone: t.telefono,
    email: t.email,
    address: t.direccion,
    logo: t.logo,
  };
}

export function profileToInput(p: Profile): TallerInput {
  return {
    nombre_personal: p.userName,
    nombre_empresa: p.workshopName,
    telefono: p.phone,
    email: p.email,
    direccion: p.address,
    logo: p.logo,
  };
}

export function useTaller() {
  return useQuery({
    queryKey: tallerKey,
    queryFn: async (): Promise<Taller | null> => {
      const res = await api.taller.$get();
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Error al cargar el perfil del taller");
      return (await res.json()) as Taller;
    },
    staleTime: 30_000,
    retry: false,
  });
}

export function useSaveTaller() {
  const qc = useQueryClient();
  const setProfile = useProfileStore((s) => s.setProfile);
  return useMutation({
    mutationFn: async (input: TallerInput): Promise<Taller> => {
      const res = await api.taller.$put({ json: input });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(err?.message ?? "Error al guardar el taller");
      }
      return (await res.json()) as Taller;
    },
    onSuccess: (taller) => {
      qc.setQueryData(tallerKey, taller);
      const profile = tallerToProfile(taller);
      if (profile) setProfile(profile);
    },
  });
}
