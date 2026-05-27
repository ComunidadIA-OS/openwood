import { useEffect } from "react";
import { NavLink, Outlet } from "react-router";

import Tour from "@/components/Tour";
import { useTourStore } from "@/stores/tour-store";

const navMain = [
  { to: "/", label: "Inicio", icon: "ph-house", tour: undefined },
  { to: "/proyectos", label: "Proyectos", icon: "ph-folders", tour: "proyectos" },
  { to: "/clientes", label: "Clientes", icon: "ph-users", tour: "clientes" },
] as const;

const itemBase = "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors";
const itemInactive =
  "font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground";
const itemActive = "bg-accent font-semibold text-accent-foreground";

export default function AppLayout() {
  const tourCompleted = useTourStore((s) => s.completed);
  const tourRunning = useTourStore((s) => s.running);
  const startTour = useTourStore((s) => s.start);

  // Auto-arranque la primera vez que el usuario llega al app shell
  useEffect(() => {
    if (!tourCompleted && !tourRunning) {
      // Esperamos un tick para que los data-tour ya estén montados
      const id = window.setTimeout(() => startTour(), 250);
      return () => window.clearTimeout(id);
    }
  }, [tourCompleted, tourRunning, startTour]);

  return (
    <div className="flex h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-card">
        <div className="flex h-16 shrink-0 items-center border-b border-border px-5">
          <NavLink to="/" aria-label="OpenWood — Inicio">
            <img src="/openwood-logo.svg" alt="OpenWood" className="h-5 w-auto" />
          </NavLink>
        </div>

        <nav className="flex-1 p-3">
          <ul className="space-y-1">
            {navMain.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === "/"}
                  data-tour={item.tour}
                  className={({ isActive }) =>
                    [itemBase, isActive ? itemActive : itemInactive].join(" ")
                  }
                >
                  <i className={`ph-bold ${item.icon} text-lg`} />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-border p-3">
          <ul className="space-y-1">
            <li>
              <NavLink
                to="/perfil"
                data-tour="perfil"
                className={({ isActive }) =>
                  [itemBase, isActive ? itemActive : itemInactive].join(" ")
                }
              >
                <i className="ph ph-storefront text-lg" />
                Mi taller
              </NavLink>
            </li>
            <li>
              <button
                type="button"
                onClick={startTour}
                className={[itemBase, itemInactive].join(" ")}
              >
                <i className="ph ph-compass text-lg" />
                Tour guiado
              </button>
            </li>
          </ul>
        </div>
      </aside>

      <main className="flex flex-1 flex-col overflow-hidden bg-muted/40">
        <Outlet />
      </main>

      <Tour />
    </div>
  );
}
