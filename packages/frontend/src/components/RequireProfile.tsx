import type { ReactNode } from "react";
import { Navigate } from "react-router";

import { useProfileStore } from "@/stores/profile-store";

export default function RequireProfile({ children }: { children: ReactNode }) {
  const profile = useProfileStore((s) => s.profile);
  if (!profile) return <Navigate to="/bienvenida" replace />;
  return <>{children}</>;
}
