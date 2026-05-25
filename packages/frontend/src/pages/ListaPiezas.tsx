import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { Pieza } from "shared/furniture-schemas";

import AssistantChatbot from "@/components/AssistantChatbot";
import StepIndicator from "@/components/StepIndicator";
import { usePiezas } from "@/hooks/analisis";
import { useProyecto } from "@/hooks/proyectos";
import { fmtEur } from "@/lib/format";
import { useFlowStore } from "@/stores/flow-store";

function dimsLabel(p: Pieza): string {
  if (p.radio > 0) {
    return `Ø ${(p.radio * 2).toFixed(0)} × ${p.alto.toFixed(0)} mm`;
  }
  return `${p.ancho.toFixed(0)} × ${p.grosor.toFixed(0)} × ${p.alto.toFixed(0)} mm`;
}

export default function ListaPiezas() {
  const { id } = useParams();
  const navigate = useNavigate();
  const proyectoId = Number(id);
  const project = useFlowStore((s) => s.project);
  const { data: proyecto } = useProyecto(Number.isFinite(proyectoId) ? proyectoId : undefined);
  const {
    data: piezas = [],
    isLoading,
    error,
  } = usePiezas(Number.isFinite(proyectoId) ? proyectoId : undefined);
  const [chatOpen, setChatOpen] = useState(false);

  const totals = useMemo(() => {
    const total = piezas.reduce((acc, p) => acc + p.precio * p.cantidad, 0);
    return { piezas: piezas.length, total };
  }, [piezas]);

  const projectName = proyecto?.nombre || project?.name || "Lista de piezas";

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-background px-8">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link to="/proyectos" className="hover:text-foreground">
            Proyectos
          </Link>
          <i className="ph ph-caret-right text-xs" />
          <span className="font-medium text-foreground">{projectName}</span>
        </div>
        <button
          type="button"
          onClick={() => navigate("/proyectos")}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <i className="ph ph-sign-out" />
          Salir
        </button>
      </header>

      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-8">
            <StepIndicator current="piezas" />
          </div>

          <div className="mb-6">
            <h1 className="mb-2 text-3xl font-bold tracking-tight">Lista de piezas y herrajes</h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              Revisa cada elemento, edita lo que no encaje y añade lo que falte antes de generar el
              presupuesto.
            </p>
            {proyecto?.analysis_notes ? (
              <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                <i className="ph-duotone ph-notepad mr-1.5 align-[-2px]" />
                <span className="font-medium text-foreground">Notas de la IA:</span>{" "}
                {proyecto.analysis_notes}
              </div>
            ) : null}
          </div>

          {isLoading ? (
            <div className="rounded-lg border border-dashed border-input bg-card/50 p-12 text-center text-muted-foreground">
              Cargando piezas…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
              {error.message}
            </div>
          ) : piezas.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card p-12 text-center text-muted-foreground">
              Este proyecto aún no tiene piezas analizadas.
            </div>
          ) : (
            <div className="mb-4 overflow-hidden rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <Th>Pieza</Th>
                    <Th>Dimensiones</Th>
                    <Th>Material</Th>
                    <Th align="right">Uds.</Th>
                    <Th align="right">Precio ud</Th>
                    <Th align="right">Precio total</Th>
                  </tr>
                </thead>
                <tbody>
                  {piezas.map((p, i) => (
                    <tr
                      key={p.id}
                      className={[
                        "transition-colors hover:bg-muted/30",
                        i < piezas.length - 1 ? "border-b border-border" : "",
                      ].join(" ")}
                    >
                      <td className="p-4 align-middle font-medium">
                        <div className="flex items-center gap-2">
                          <i
                            className={[
                              "shrink-0 text-base text-muted-foreground",
                              p.radio > 0 ? "ph ph-cylinder" : "ph ph-cube",
                            ].join(" ")}
                          />
                          <span>{p.nombre ?? "—"}</span>
                        </div>
                      </td>
                      <td className="p-4 align-middle text-muted-foreground tabular-nums">
                        {dimsLabel(p)}
                      </td>
                      <td className="p-4 align-middle">{p.material}</td>
                      <td className="p-4 text-right align-middle tabular-nums">{p.cantidad}</td>
                      <td className="p-4 text-right align-middle text-muted-foreground tabular-nums">
                        {fmtEur(p.precio)}
                      </td>
                      <td className="p-4 text-right align-middle font-semibold tabular-nums">
                        {fmtEur(p.precio * p.cantidad)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mb-3 flex items-center gap-5 rounded-lg border border-border bg-card p-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <i className="ph-duotone ph-chat-circle-dots text-2xl text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="mb-1 text-base font-semibold">Asistente de carpintería</h3>
              <p
                className="text-sm leading-relaxed text-muted-foreground"
                dangerouslySetInnerHTML={{
                  __html:
                    'Pregunta dudas sobre materiales, herrajes, técnicas o equivalencias (¿me sirve M8 si no tengo M6?). <span class="font-medium text-foreground">Solo aconseja</span>, no edita tus piezas.',
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent"
            >
              <i className="ph-bold ph-chat-circle-dots" />
              Abrir asistente
            </button>
          </div>

          <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <i className="ph ph-info mt-0.5 shrink-0 text-lg" />
              <p className="leading-relaxed">
                La IA propone, tú decides. La edición/añadido manual de piezas llegará en la
                siguiente iteración — los precios actuales son estimados a partir de volumen ×
                material.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="flex h-20 shrink-0 items-center gap-3 border-t border-border bg-background px-8">
        <button
          type="button"
          onClick={() => navigate(`/proyecto/${id}/subir-foto`)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent"
        >
          <i className="ph-bold ph-arrow-left" />
          Volver a la foto
        </button>
        <div className="flex-1 text-center text-sm text-muted-foreground">
          {totals.piezas} tipo{totals.piezas === 1 ? "" : "s"} de pieza ·{" "}
          <span className="font-semibold text-foreground tabular-nums">{fmtEur(totals.total)}</span>{" "}
          en materiales
        </div>
        <button
          type="button"
          onClick={() => navigate(`/proyecto/${id}/presupuesto`)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Generar presupuesto
          <i className="ph-bold ph-arrow-right" />
        </button>
      </footer>

      <AssistantChatbot open={chatOpen} onClose={() => setChatOpen(false)} />
    </>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th
      className={[
        "h-11 px-4 align-middle text-xs font-semibold tracking-wider text-muted-foreground uppercase",
        align === "right" ? "text-right" : "text-left",
      ].join(" ")}
    >
      {children}
    </th>
  );
}
