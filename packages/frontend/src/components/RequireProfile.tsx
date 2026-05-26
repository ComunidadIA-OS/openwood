import { type ReactNode, useEffect, useRef } from "react";
import { Navigate } from "react-router";

import { profileToInput, tallerToProfile, useSaveTaller, useTaller } from "@/hooks/taller";
import type { Profile } from "@/stores/profile-store";
import { useProfileStore } from "@/stores/profile-store";

const LEGACY_KEY = "openwood_profile";

function readLegacyProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const wrapper = JSON.parse(raw) as { state?: { profile?: Profile | null } };
    const p = wrapper.state?.profile;
    if (!p || !p.userName?.trim() || !p.workshopName?.trim()) return null;
    return {
      userName: p.userName,
      workshopName: p.workshopName,
      phone: p.phone ?? "",
      email: p.email ?? "",
      address: p.address ?? "",
      logo: p.logo ?? "",
    };
  } catch {
    return null;
  }
}

function clearLegacyProfile() {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}

export default function RequireProfile({ children }: { children: ReactNode }) {
  const { data, isLoading, isError } = useTaller();
  const setProfile = useProfileStore((s) => s.setProfile);
  const profile = useProfileStore((s) => s.profile);
  const saveTaller = useSaveTaller();
  const { mutateAsync: migrateProfile } = saveTaller;
  const hydratedRef = useRef(false);
  const migratingRef = useRef(false);

  useEffect(() => {
    if (data && !hydratedRef.current) {
      hydratedRef.current = true;
      const next = tallerToProfile(data);
      if (next) setProfile(next);
      clearLegacyProfile();
      return;
    }
    if (data === null && !migratingRef.current) {
      const legacy = readLegacyProfile();
      if (legacy) {
        migratingRef.current = true;
        migrateProfile(profileToInput(legacy))
          .then(() => clearLegacyProfile())
          .catch(() => {
            migratingRef.current = false;
          });
      }
    }
  }, [data, setProfile, migrateProfile]);

  if (isLoading || saveTaller.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <img src="/openwood-logo.svg" alt="OpenWood" className="h-7 w-auto opacity-80" />
          <span className="text-xs">Cargando…</span>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="max-w-sm rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center text-sm text-destructive">
          No se ha podido conectar con el backend. Verifica que esté arrancado y recarga la página.
        </div>
      </div>
    );
  }

  if (!data && !profile) {
    return <Navigate to="/bienvenida" replace />;
  }

  return <>{children}</>;
}
