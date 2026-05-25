import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { Cliente } from "shared/cliente-schemas";
import type { Presupuesto as PresupuestoModel } from "shared/presupuesto-schemas";
import type { Proyecto } from "shared/proyecto-schemas";
import { toast } from "sonner";

import MaterialesCard from "@/components/MaterialesCard";
import OtrosCostesCard from "@/components/OtrosCostesCard";
import StepIndicator from "@/components/StepIndicator";
import TotalCard from "@/components/TotalCard";
import { usePiezas } from "@/hooks/analisis";
import { useClientes } from "@/hooks/clientes";
import { usePresupuesto, useSavePresupuesto } from "@/hooks/presupuestos";
import { useProyecto } from "@/hooks/proyectos";
import { descargarBlob, generarDossierPDF, nombreFichero } from "@/lib/dossier";
import type { DossierCliente } from "@/lib/dossier";
import { fmtEur } from "@/lib/format";
import { agruparPiezas } from "@/lib/materiales";
import { calcularTotales } from "@/lib/presupuesto-calc";
import { useFlowStore } from "@/stores/flow-store";
import type { OtroConcepto } from "@/stores/presupuesto-store";
import { usePresupuestoStore } from "@/stores/presupuesto-store";
import { useProfileStore } from "@/stores/profile-store";

function resolveCliente(
  proyecto: Proyecto | undefined,
  clientes: Cliente[],
): DossierCliente | null {
  if (!proyecto) return null;
  const cliente = clientes.find((c) => c.id === proyecto.cliente_id);
  if (cliente) {
    return {
      nombre: cliente.nombre,
      email: cliente.email,
      telefono: cliente.telefono,
      direccion: cliente.direccion,
    };
  }
  return { nombre: proyecto.cliente_nombre, email: null, telefono: null, direccion: null };
}

function resolveOtro(otro: OtroConcepto): { nombre: string; valor: number } | null {
  if (!otro.visible) return null;
  const nombre = otro.nombre.trim();
  if (!nombre) return null;
  return { nombre, valor: otro.valor };
}

function useRedirectIfSinPiezas(hasPiezas: boolean | undefined, id: string | undefined) {
  const navigate = useNavigate();
  useEffect(() => {
    if (hasPiezas === false) {
      toast.info("Sube primero una foto para generar el presupuesto");
      navigate(`/proyecto/${id}/subir-foto`, { replace: true });
    }
  }, [hasPiezas, navigate, id]);
}

function usePresupuestoSync(
  enabledId: number | undefined,
  presupuestoGuardado: PresupuestoModel | null | undefined,
) {
  const resetIfDifferent = usePresupuestoStore((s) => s.resetIfDifferent);
  const hydrateFromServer = usePresupuestoStore((s) => s.hydrateFromServer);
  useEffect(() => {
    if (enabledId !== undefined) resetIfDifferent(enabledId);
  }, [enabledId, resetIfDifferent]);
  useEffect(() => {
    if (enabledId !== undefined && presupuestoGuardado) {
      hydrateFromServer(enabledId, presupuestoGuardado);
    }
  }, [enabledId, presupuestoGuardado, hydrateFromServer]);
}

export default function Presupuesto() {
  const { id } = useParams();
  const navigate = useNavigate();
  const proyectoId = Number(id);
  const enabledId = Number.isFinite(proyectoId) ? proyectoId : undefined;
  const project = useFlowStore((s) => s.project);
  const { data: proyecto } = useProyecto(enabledId);
  const { data: piezas = [] } = usePiezas(enabledId);
  const { data: presupuestoGuardado } = usePresupuesto(enabledId);
  const { data: clientes = [] } = useClientes();
  const profile = useProfileStore((s) => s.profile);
  const savePresupuesto = useSavePresupuesto(enabledId);
  const successRef = useRef<HTMLDialogElement>(null);
  const [descargado, setDescargado] = useState(false);

  useRedirectIfSinPiezas(proyecto?.has_piezas, id);
  usePresupuestoSync(enabledId, presupuestoGuardado);

  const horasMo = usePresupuestoStore((s) => s.horasMo);
  const tarifaMo = usePresupuestoStore((s) => s.tarifaMo);
  const acabado = usePresupuestoStore((s) => s.acabado);
  const transporte = usePresupuestoStore((s) => s.transporte);
  const otro = usePresupuestoStore((s) => s.otro);

  const grupos = useMemo(() => agruparPiezas(piezas), [piezas]);
  const subtotalMateriales = grupos.estructurales.subtotal + grupos.herrajes.subtotal;
  const totales = useMemo(
    () =>
      calcularTotales({
        subtotalMateriales,
        horasMo,
        tarifaMo,
        acabado,
        transporte,
        otro,
      }),
    [subtotalMateriales, horasMo, tarifaMo, acabado, transporte, otro],
  );

  const projectName = proyecto?.nombre ?? project?.name ?? "Presupuesto";

  async function handleFinalizar() {
    if (savePresupuesto.isPending) return;
    try {
      await savePresupuesto.mutateAsync({
        horas_mo: horasMo,
        tarifa_mo: tarifaMo,
        acabado,
        transporte,
        otro_nombre: otro.visible && otro.nombre.trim() ? otro.nombre.trim() : null,
        otro_valor: otro.visible ? otro.valor : 0,
      });
      successRef.current?.showModal();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar el presupuesto");
    }
  }

  function handleIrAProyectos() {
    successRef.current?.close();
    toast.success("Proyecto guardado correctamente");
    navigate("/proyectos");
  }

  function handleDescargarDossier() {
    if (descargado) {
      toast.info("El dossier ya está descargado");
      return;
    }
    const blob = generarDossierPDF({
      proyecto: {
        nombre: projectName,
        created_at: proyecto?.created_at ?? new Date().toISOString(),
      },
      cliente: resolveCliente(proyecto, clientes),
      taller: profile,
      piezas,
      presupuesto: {
        horasMo,
        tarifaMo,
        acabado,
        transporte,
        otro: resolveOtro(otro),
        subtotalMateriales,
        subtotalSinIva: totales.subtotalSinIva,
        iva: totales.iva,
        total: totales.total,
      },
    });
    descargarBlob(blob, nombreFichero(projectName));
    setDescargado(true);
    toast.success("Dossier descargado");
  }

  return (
    <>
      <PresupuestoHeader projectName={projectName} navigate={navigate} />
      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-8">
            <StepIndicator current="presupuesto" />
          </div>
          <div className="mb-6">
            <h1 className="mb-2 text-3xl font-bold tracking-tight">Presupuesto del proyecto</h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              Revisa los materiales calculados a partir de las piezas y añade los costes adicionales
              para componer el presupuesto final.
            </p>
          </div>
          <PresupuestoGuardadoBanner presupuesto={presupuestoGuardado} />
          <div className="grid gap-4">
            <MaterialesCard
              proyectoId={id}
              estructurales={grupos.estructurales}
              herrajes={grupos.herrajes}
              subtotal={subtotalMateriales}
            />
            <OtrosCostesCard />
            <TotalCard
              subtotalMateriales={subtotalMateriales}
              totalMo={totales.totalMo}
              acabado={acabado}
              transporte={transporte}
              otro={otro}
              totales={totales}
            />
            <DescargarDossierCard descargado={descargado} onDescargar={handleDescargarDossier} />
          </div>
        </div>
      </section>
      <PresupuestoFooter
        id={id}
        navigate={navigate}
        total={totales.total}
        onFinalizar={handleFinalizar}
        disabled={savePresupuesto.isPending || piezas.length === 0}
        saving={savePresupuesto.isPending}
      />
      <SuccessModal
        ref={successRef}
        descargado={descargado}
        onDescargar={handleDescargarDossier}
        onIrAProyectos={handleIrAProyectos}
      />
    </>
  );
}

function PresupuestoGuardadoBanner({
  presupuesto,
}: {
  presupuesto: PresupuestoModel | null | undefined;
}) {
  if (!presupuesto) return null;
  const fecha = new Date(presupuesto.created_at).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <div
      data-testid="presupuesto-guardado-banner"
      className="mb-4 flex items-center gap-2 rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground"
    >
      <i className="ph ph-info text-base" />
      <span>
        Presupuesto guardado el <span className="font-medium text-foreground">{fecha}</span>. Edita
        y pulsa &quot;Finalizar&quot; para sobrescribirlo.
      </span>
    </div>
  );
}

function PresupuestoHeader({
  projectName,
  navigate,
}: {
  projectName: string;
  navigate: ReturnType<typeof useNavigate>;
}) {
  function handleExit() {
    if (confirm("¿Salir del proyecto sin guardar?")) {
      navigate("/proyectos");
    }
  }
  return (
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
        onClick={handleExit}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <i className="ph ph-sign-out" />
        Salir
      </button>
    </header>
  );
}

function PresupuestoFooter({
  id,
  navigate,
  total,
  onFinalizar,
  disabled,
  saving,
}: {
  id: string | undefined;
  navigate: ReturnType<typeof useNavigate>;
  total: number;
  onFinalizar: () => void;
  disabled: boolean;
  saving: boolean;
}) {
  return (
    <footer className="flex h-20 shrink-0 items-center gap-3 border-t border-border bg-background px-8">
      <button
        type="button"
        onClick={() => navigate(`/proyecto/${id}/lista-piezas`)}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent"
      >
        <i className="ph-bold ph-arrow-left" />
        Volver a las piezas
      </button>
      <div className="flex-1 text-center text-sm text-muted-foreground">
        Total{" "}
        <span className="font-semibold text-foreground tabular-nums" data-testid="footer-total">
          {fmtEur(total)}
        </span>{" "}
        IVA incluido
      </div>
      <button
        type="button"
        onClick={onFinalizar}
        disabled={disabled}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? (
          <>
            Guardando…
            <i className="ph-bold ph-circle-notch animate-spin" />
          </>
        ) : (
          <>
            Finalizar y guardar proyecto
            <i className="ph-bold ph-check" />
          </>
        )}
      </button>
    </footer>
  );
}

function DescargarDossierCard({
  descargado,
  onDescargar,
}: {
  descargado: boolean;
  onDescargar: () => void;
}) {
  return (
    <div className="mt-2 flex items-center gap-5 rounded-lg border border-border bg-card p-5">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-primary/10">
        <i className="ph-duotone ph-file-text text-2xl text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="mb-1 flex items-center gap-2 text-base font-semibold">
          Dossier completo del proyecto
          {descargado && (
            <span
              data-testid="dossier-badge"
              className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/15 px-2 py-0.5 text-xs font-semibold text-success"
            >
              <i className="ph-bold ph-check" />
              Descargado
            </span>
          )}
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">
          PDF con los datos del cliente, el resumen de piezas y el desglose del presupuesto. Listo
          para enviar.
        </p>
      </div>
      <button
        type="button"
        onClick={onDescargar}
        data-testid="descargar-dossier"
        className={
          descargado
            ? "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-success/30 bg-background px-4 text-sm font-medium text-success"
            : "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent"
        }
      >
        {descargado ? (
          <>
            <i className="ph-bold ph-check" />
            Descargado
          </>
        ) : (
          <>
            <i className="ph-bold ph-download-simple" />
            Descargar dossier
          </>
        )}
      </button>
    </div>
  );
}

function SuccessModal({
  ref,
  descargado,
  onDescargar,
  onIrAProyectos,
}: {
  ref: React.RefObject<HTMLDialogElement | null>;
  descargado: boolean;
  onDescargar: () => void;
  onIrAProyectos: () => void;
}) {
  return (
    <dialog
      ref={ref}
      className="m-auto w-full max-w-sm rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col items-center px-8 py-10 text-center">
        <div className="relative mb-6 h-24 w-24">
          <div className="success-check-bg absolute inset-0 rounded-full bg-success/10" />
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 80 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle cx="40" cy="40" r="38" stroke="oklch(94% 0 0)" strokeWidth="4" fill="none" />
            <circle
              className="spinner-arc"
              cx="40"
              cy="40"
              r="38"
              stroke="#00776f"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              className="success-check-mark"
              d="M25 41 L36 52 L56 30"
              stroke="#00776f"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h2 className="success-modal-text text-xl font-semibold">¡Proyecto guardado!</h2>
        <p className="success-modal-text mt-2 text-sm text-muted-foreground">
          {descargado
            ? "Lo tienes disponible en Proyectos con el dossier ya descargado."
            : "Lo tienes disponible en Proyectos."}
        </p>
        <div className="success-modal-text mt-6 flex w-full flex-col gap-2">
          {!descargado && (
            <button
              type="button"
              onClick={onDescargar}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <i className="ph-bold ph-download-simple" />
              Descargar dossier
            </button>
          )}
          <button
            type="button"
            onClick={onIrAProyectos}
            className={
              descargado
                ? "inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                : "inline-flex h-9 w-full items-center justify-center rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            }
          >
            Ir a Proyectos
            {descargado && <i className="ph-bold ph-arrow-right" />}
          </button>
        </div>
      </div>
    </dialog>
  );
}
