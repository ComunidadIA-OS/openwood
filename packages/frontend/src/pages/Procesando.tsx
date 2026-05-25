import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";

import { useAnalizar } from "@/hooks/analisis";
import { imagenUrl } from "@/hooks/imagen";
import { useFlowStore } from "@/stores/flow-store";

const checklistSteps = [
  "Analizando la imagen",
  "Identificando las piezas",
  "Calculando las dimensiones",
  "Reconociendo los materiales",
  "Generando el presupuesto",
];

export default function Procesando() {
  const { id } = useParams();
  const navigate = useNavigate();
  const photo = useFlowStore((s) => s.photo);
  const project = useFlowStore((s) => s.project);
  const analizar = useAnalizar();
  const [activeStep, setActiveStep] = useState(0);
  const startedRef = useRef(false);

  const mutateAsync = analizar.mutateAsync;
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const proyectoId = Number(id);
    if (!Number.isFinite(proyectoId)) {
      toast.error("Proyecto inválido");
      navigate("/proyectos");
      return;
    }
    void (async () => {
      try {
        const result = await mutateAsync(proyectoId);
        navigate(`/proyecto/${result.proyecto_id}/lista-piezas`, {
          replace: true,
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Error al analizar");
      }
    })();
  }, [id, mutateAsync, navigate]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveStep((s) => (s < checklistSteps.length - 1 ? s + 1 : s));
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  function cancelAnalysis() {
    if (confirm("¿Cancelar el análisis y volver a proyectos?")) {
      toast.info("Análisis cancelado");
      navigate("/proyectos");
    }
  }

  const projectName = project?.name || "Procesando proyecto";
  const imageSrc = photo?.imagenId
    ? imagenUrl(photo.imagenId)
    : (photo?.dataUrl ?? "https://picsum.photos/seed/mueble-cliente/600/600");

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
          onClick={cancelAnalysis}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <i className="ph ph-sign-out" />
          Salir
        </button>
      </header>

      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-8">
            <nav className="flex items-center gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <i className="ph-duotone ph-spinner-gap animate-spin text-xs" />
                </span>
                Foto
              </span>
              <i className="ph ph-caret-right text-muted-foreground" />
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-input bg-background text-[11px] font-bold">
                  2
                </span>
                Piezas
              </span>
              <i className="ph ph-caret-right text-muted-foreground" />
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-input bg-background text-[11px] font-bold">
                  3
                </span>
                Presupuesto
              </span>
            </nav>
          </div>

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className="order-2 lg:order-1">
              <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold tracking-tight lg:text-3xl">
                Procesando con IA
                <span className="ml-1 inline-flex gap-0.5">
                  <span className="dot h-1.5 w-1.5 rounded-full bg-primary" />
                  <span className="dot h-1.5 w-1.5 rounded-full bg-primary" />
                  <span className="dot h-1.5 w-1.5 rounded-full bg-primary" />
                </span>
              </h1>
              <p className="mb-8 text-sm text-muted-foreground">
                Esto puede tardar un momento. No cierres esta ventana.
              </p>

              <ul className="mb-8 space-y-3 text-base">
                {checklistSteps.map((label, i) => {
                  const state = i < activeStep ? "done" : i === activeStep ? "active" : "pending";
                  return (
                    <li
                      key={label}
                      className={[
                        "flex items-center gap-3 transition-colors duration-200",
                        state === "pending" ? "text-muted-foreground" : "text-foreground",
                      ].join(" ")}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center">
                        {state === "done" ? (
                          <i className="ph-fill ph-check-circle text-lg text-success" />
                        ) : state === "active" ? (
                          <i className="ph-duotone ph-spinner-gap animate-spin text-lg text-primary" />
                        ) : (
                          <i className="ph ph-circle text-lg" />
                        )}
                      </span>
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ul>

              <button
                type="button"
                onClick={cancelAnalysis}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <i className="ph ph-x" />
                Cancelar análisis
              </button>
            </div>

            <div className="order-1 lg:order-2">
              <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-xl border border-border bg-muted shadow-lg">
                <img
                  src={imageSrc}
                  alt="Imagen del mueble"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="scanner-glow" />
                <div className="scanner-line" />
                <div className="absolute top-3 left-3 h-6 w-6 rounded-tl-md border-t-2 border-l-2 border-primary" />
                <div className="absolute top-3 right-3 h-6 w-6 rounded-tr-md border-t-2 border-r-2 border-primary" />
                <div className="absolute bottom-3 left-3 h-6 w-6 rounded-bl-md border-b-2 border-l-2 border-primary" />
                <div className="absolute right-3 bottom-3 h-6 w-6 rounded-br-md border-r-2 border-b-2 border-primary" />
              </div>
            </div>
          </div>

          <p className="mt-10 text-center text-xs text-muted-foreground">
            <i className="ph ph-info align-[-2px]" /> Procesando con Gemini (Google). La imagen sale
            de tu equipo durante el procesamiento.
          </p>
        </div>
      </section>
    </>
  );
}
