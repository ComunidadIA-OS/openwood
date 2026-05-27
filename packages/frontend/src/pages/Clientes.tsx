import { useMemo, useState } from "react";
import type { Cliente } from "shared/cliente-schemas";
import { toast } from "sonner";

import NewClientDialog from "@/components/NewClientDialog";
import PageHeader from "@/components/PageHeader";
import { useClientes, useDeleteCliente } from "@/hooks/clientes";
import { useProyectos } from "@/hooks/proyectos";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export default function Clientes() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Cliente | null>(null);
  const [search, setSearch] = useState("");
  const { data: clientes = [], isLoading, error } = useClientes();
  const { data: proyectos = [] } = useProyectos();
  const deleteCliente = useDeleteCliente();

  const proyectosPorCliente = useMemo(() => {
    const map = new Map<number, { total: number; activos: number }>();
    for (const p of proyectos) {
      const entry = map.get(p.cliente_id) ?? { total: 0, activos: 0 };
      entry.total += 1;
      if (p.estado === "abierto") entry.activos += 1;
      map.set(p.cliente_id, entry);
    }
    return map;
  }, [proyectos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        (c.email?.toLowerCase().includes(q) ?? false) ||
        (c.telefono?.replace(/\s+/g, "").includes(q.replace(/\s+/g, "")) ?? false),
    );
  }, [clientes, search]);

  async function handleDelete(c: Cliente) {
    if (!confirm(`¿Eliminar a "${c.nombre}"?`)) return;
    try {
      await deleteCliente.mutateAsync(c.id);
      toast.success(`"${c.nombre}" eliminado`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al eliminar");
    }
  }

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={`${clientes.length} cliente${clientes.length === 1 ? "" : "s"}`}
        actions={
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <i className="ph-bold ph-plus" />
            Nuevo cliente
          </button>
        }
      />

      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-5 flex items-center gap-3">
            <div className="relative max-w-sm flex-1">
              <i className="ph ph-magnifying-glass absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Buscar por nombre, teléfono o email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="rounded-lg border border-dashed border-input bg-card/50 p-12 text-center text-muted-foreground">
              Cargando clientes…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
              {error.message}
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-input bg-card/50 p-12 text-center">
              <i className="ph-duotone ph-magnifying-glass mb-3 text-4xl text-muted-foreground" />
              <p className="text-sm font-medium">
                {clientes.length === 0 ? "Aún no tienes clientes" : "No hay clientes que coincidan"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {clientes.length === 0
                  ? 'Pulsa "Nuevo cliente" para crear el primero.'
                  : "Prueba con otro nombre, teléfono o email."}
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <Th>Cliente</Th>
                    <Th>Teléfono</Th>
                    <Th>Email</Th>
                    <Th>Proyectos</Th>
                    <th className="h-11 w-20" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c, i) => (
                    <tr
                      key={c.id}
                      className={[
                        "transition-colors hover:bg-muted/30",
                        i < filtered.length - 1 ? "border-b border-border" : "",
                      ].join(" ")}
                    >
                      <td className="p-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                            {initials(c.nombre)}
                          </div>
                          <p className="truncate font-semibold">{c.nombre}</p>
                        </div>
                      </td>
                      <td className="p-4 align-middle text-muted-foreground tabular-nums">
                        {c.telefono || "—"}
                      </td>
                      <td className="p-4 align-middle text-muted-foreground">{c.email || "—"}</td>
                      <td className="p-4 align-middle">
                        {(() => {
                          const stats = proyectosPorCliente.get(c.id);
                          if (!stats || stats.total === 0) {
                            return <span className="text-muted-foreground">Sin proyectos</span>;
                          }
                          return (
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{stats.total}</span>
                              {stats.activos > 0 && (
                                <>
                                  <span className="text-xs text-muted-foreground">·</span>
                                  <span className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                    {stats.activos} activo{stats.activos === 1 ? "" : "s"}
                                  </span>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="p-4 pr-3 text-right align-middle">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing(c)}
                            aria-label="Editar"
                            title="Editar"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            <i className="ph ph-pencil-simple text-base" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            aria-label="Eliminar"
                            title="Eliminar"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <i className="ph ph-trash text-base" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6 rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <i className="ph ph-shield-check mt-0.5 shrink-0 text-base" />
              <p>
                Los datos de tus clientes se guardan{" "}
                <span className="font-medium text-foreground">solo en tu equipo</span>. OpenWood no
                los sincroniza con servidores externos.
              </p>
            </div>
          </div>
        </div>
      </section>

      <NewClientDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
      <NewClientDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        cliente={editing}
      />
    </>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="h-11 px-4 text-left align-middle text-xs font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </th>
  );
}
