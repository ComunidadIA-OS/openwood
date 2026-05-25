import { NavLink, Outlet } from "react-router";
import { toast } from "sonner";

const navMain = [
  { to: "/", label: "Inicio", icon: "ph-house" },
  { to: "/proyectos", label: "Proyectos", icon: "ph-folders" },
  { to: "/clientes", label: "Clientes", icon: "ph-users" },
];

const navBottom: Array<
  { label: string; icon: string } & ({ to: string } | { onClick: () => void })
> = [
  { to: "/perfil", label: "Mi taller", icon: "ph-storefront" },
  {
    label: "Tour guiado",
    icon: "ph-compass",
    onClick: () => toast.info("Tour guiado pendiente"),
  },
  {
    label: "Ayuda",
    icon: "ph-question",
    onClick: () => toast.info("Ayuda pendiente"),
  },
];

const itemBase = "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors";
const itemInactive =
  "font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground";
const itemActive = "bg-accent font-semibold text-accent-foreground";

export default function AppLayout() {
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
            {navBottom.map((item) =>
              "to" in item ? (
                <li key={item.label}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      [itemBase, isActive ? itemActive : itemInactive].join(" ")
                    }
                  >
                    <i className={`ph ${item.icon} text-lg`} />
                    {item.label}
                  </NavLink>
                </li>
              ) : (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.onClick}
                    className={[itemBase, itemInactive].join(" ")}
                  >
                    <i className={`ph ${item.icon} text-lg`} />
                    {item.label}
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      </aside>

      <main className="flex flex-1 flex-col overflow-hidden bg-muted/40">
        <Outlet />
      </main>
    </div>
  );
}
