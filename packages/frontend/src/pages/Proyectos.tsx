import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { Proyecto } from "shared/proyecto-schemas";
import { toast } from "sonner";

import NewProjectDialog from "@/components/NewProjectDialog";
import PageHeader from "@/components/PageHeader";
import { useDeleteProyecto, useProyectos } from "@/hooks/proyectos";
import { useFlowStore } from "@/stores/flow-store";

type Filter = "all" | "abierto" | "cerrado";

const filters: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "abierto", label: "Abiertos" },
  { value: "cerrado", label: "Cerrados" },
];

export default function Proyectos() {
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const { data: proyectos = [], isLoading, error } = useProyectos();
  const deleteProyecto = useDeleteProyecto();
  const setFlowProject = useFlowStore((s) => s.setProject);

  const abiertos = proyectos.filter((p) => p.estado === "abierto").length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return proyectos.filter((p) => {
      if (filter !== "all" && p.estado !== filter) return false;
      if (!q) return true;
      return p.nombre.toLowerCase().includes(q) || p.cliente_nombre.toLowerCase().includes(q);
    });
  }, [proyectos, filter, search]);

  function openProject(p: Proyecto) {
    setFlowProject({
      id: String(p.id),
      name: p.nombre,
      description: p.descripcion ?? "",
      clientId: String(p.cliente_id),
      clientName: p.cliente_nombre,
    });
    if (p.has_piezas) navigate(`/proyecto/${p.id}/lista-piezas`);
    else navigate(`/proyecto/${p.id}/subir-foto`);
  }

  async function handleDelete(p: Proyecto, e: React.MouseEvent) {
    e.stopPropagation();
    if (!confirm(`¿Eliminar el proyecto "${p.nombre}"?`)) return;
    try {
      await deleteProyecto.mutateAsync(p.id);
      toast.success(`"${p.nombre}" eliminado`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al eliminar");
    }
  }

  return (
    <>
      <PageHeader
        title="Proyectos"
        subtitle={`${proyectos.length} proyecto${proyectos.length === 1 ? "" : "s"} · ${abiertos} abierto${abiertos === 1 ? "" : "s"}`}
        actions={
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <i className="ph-bold ph-plus" />
            Nuevo proyecto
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
                placeholder="Buscar por proyecto o cliente…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
              />
            </div>

            <div className="inline-flex items-center rounded-md border border-input bg-background p-0.5 text-sm">
              {filters.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilter(f.value)}
                  className={[
                    "h-8 rounded-[5px] px-3 font-medium",
                    filter === f.value
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="rounded-lg border border-dashed border-input bg-card/50 p-12 text-center text-muted-foreground">
              Cargando proyectos…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
              {error.message}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card p-12 text-center text-muted-foreground">
              {proyectos.length === 0
                ? 'Aún no tienes proyectos. Pulsa "Nuevo proyecto" para crear el primero.'
                : "No hay proyectos que coincidan con tu búsqueda."}
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <Th>Proyecto</Th>
                    <Th>Cliente</Th>
                    <Th>Estado</Th>
                    <Th>Progreso</Th>
                    <Th>Creado</Th>
                    <th className="h-11 w-20" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p, i) => (
                    <tr
                      key={p.id}
                      onClick={() => openProject(p)}
                      className={[
                        "cursor-pointer transition-colors hover:bg-muted/30",
                        i < filtered.length - 1 ? "border-b border-border" : "",
                      ].join(" ")}
                    >
                      <td className="p-4 align-middle">
                        <div className="flex items-center gap-3">
                          {p.imagen_id ? (
                            <img
                              src={`/api/imagen/${p.imagen_id}`}
                              alt=""
                              loading="lazy"
                              className="h-10 w-10 shrink-0 rounded-md bg-muted object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <i className="ph ph-image text-lg" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{p.nombre}</p>
                            {p.descripcion ? (
                              <p className="truncate text-xs text-muted-foreground">
                                {p.descripcion}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 align-middle">{p.cliente_nombre}</td>
                      <td className="p-4 align-middle">
                        <StatusBadge proyecto={p} />
                      </td>
                      <td className="p-4 align-middle text-muted-foreground">
                        {p.has_piezas
                          ? "Piezas analizadas"
                          : p.has_imagen
                            ? "Foto subida"
                            : "Sin foto"}
                      </td>
                      <td className="p-4 align-middle text-muted-foreground tabular-nums">
                        {p.created_at.slice(0, 10)}
                      </td>
                      <td className="p-4 pr-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={(e) => handleDelete(p, e)}
                          aria-label="Eliminar"
                          title="Eliminar"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <i className="ph ph-trash text-base" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <NewProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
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

function StatusBadge({ proyecto }: { proyecto: Proyecto }) {
  if (proyecto.estado === "abierto") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        Abierto
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-foreground/15 bg-foreground/[0.07] px-2 py-0.5 text-xs font-semibold text-foreground">
      <i className="ph-bold ph-check-circle" />
      Cerrado
    </span>
  );
}
