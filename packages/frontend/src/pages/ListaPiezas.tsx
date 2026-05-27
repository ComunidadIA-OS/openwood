import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  MATERIAL_VALUES,
  materialLabel,
  type Pieza,
  type PiezaCreate,
  type PiezaPatch,
} from "shared/furniture-schemas";
import { toast } from "sonner";

import Pieza3DViewer from "@/components/Pieza3DViewer";
import StepIndicator from "@/components/StepIndicator";
import {
  type ChatMessage,
  useChat,
  useCreatePieza,
  useDeletePieza,
  usePiezas,
  useUpdatePieza,
} from "@/hooks/analisis";
import {
  glbUrlForPieza,
  useGenerarGlbs,
  useGenerarPlanos,
  usePlanosProgress,
} from "@/hooks/freecad";
import { useProyecto } from "@/hooks/proyectos";
import { fmtEur } from "@/lib/format";
import { useFlowStore } from "@/stores/flow-store";

const MM_PER_CM = 10;
const TARIFA_PIEZA_EUR_PER_CM3 = 0.004;

const MATERIAL_FACTOR: Record<string, number> = {
  pino: 1.0,
  roble: 1.7,
  haya: 1.3,
  nogal: 2.1,
  cerezo: 1.8,
  castano: 1.4,
  contrachapado: 0.78,
  mdf: 0.55,
  aglomerado: 0.45,
  tablero_alistonado: 1.1,
};

function priceBoxCm(
  lCm: number,
  wCm: number,
  hCm: number,
  material: string,
): number {
  const vol = lCm * wCm * hCm;
  const factor = MATERIAL_FACTOR[material] ?? 1.0;
  return Math.max(
    0.5,
    Math.round(vol * TARIFA_PIEZA_EUR_PER_CM3 * factor * 100) / 100,
  );
}

function priceCylinderCm(dCm: number, hCm: number, material: string): number {
  const r = dCm / 2;
  const vol = Math.PI * r * r * hCm;
  const factor = MATERIAL_FACTOR[material] ?? 1.0;
  return Math.max(
    0.5,
    Math.round(vol * TARIFA_PIEZA_EUR_PER_CM3 * factor * 100) / 100,
  );
}

function mmToCm(mm: number): number {
  return Math.round((mm / MM_PER_CM) * 10) / 10;
}

function cmToMm(cm: number): number {
  return Math.round(cm * MM_PER_CM);
}

function dimsLabel(p: Pieza): string {
  if (p.tipo === "herraje") return "—";
  if (p.radio > 0) {
    return `Ø ${mmToCm(p.radio * 2).toFixed(1)} × ${mmToCm(p.alto).toFixed(1)} cm`;
  }
  return `${mmToCm(p.ancho).toFixed(1)} × ${mmToCm(p.grosor).toFixed(1)} × ${mmToCm(p.alto).toFixed(1)} cm`;
}

function isCylinder(p: Pieza): boolean {
  return p.tipo !== "herraje" && p.radio > 0;
}

type EditState = {
  piezaId: number;
  tipo: "pieza" | "herraje";
  cylinder: boolean;
  nombre: string;
  material: string;
  cantidad: string;
  ancho: string;
  alto: string;
  grosor: string;
  diametro: string;
  precioUd: string;
  descripcion: string;
};

type AddState = {
  step: "type" | "form";
  tipo: "panel" | "cylinder" | "hardware" | null;
  nombre: string;
  material: string;
  cantidad: string;
  ancho: string;
  alto: string;
  grosor: string;
  diametro: string;
  precioUd: string;
  descripcion: string;
};

const emptyAdd: AddState = {
  step: "type",
  tipo: null,
  nombre: "",
  material: "pino",
  cantidad: "1",
  ancho: "",
  alto: "",
  grosor: "",
  diametro: "",
  precioUd: "",
  descripcion: "",
};

export default function ListaPiezas() {
  const { id } = useParams();
  const navigate = useNavigate();
  const proyectoId = Number(id);
  const validId = Number.isFinite(proyectoId) ? proyectoId : undefined;
  const project = useFlowStore((s) => s.project);
  const { data: proyecto } = useProyecto(validId);
  const { data: piezas = [], isLoading, error } = usePiezas(validId);

  const createMut = useCreatePieza(proyectoId);
  const updateMut = useUpdatePieza(proyectoId);
  const deleteMut = useDeletePieza(proyectoId);
  const planosMut = useGenerarPlanos(proyectoId);
  const planosProgress = usePlanosProgress(proyectoId, planosMut.isPending);
  const glbsMut = useGenerarGlbs(proyectoId);
  const planosLabel = (() => {
    const p = planosProgress.data;
    if (!p || p.phase === "idle" || p.phase === "starting") return "Comenzando…";
    if (p.phase === "piece") return `Generando ${p.current}/${p.total}`;
    if (p.phase === "done") return "Finalizando…";
    if (p.phase === "error") return "Error";
    return "Generando…";
  })();
  const [glbReady, setGlbReady] = useState<Set<number>>(new Set());
  const preloadRef = useRef(false);
  const { mutateAsync: triggerGlbs } = glbsMut;

  const piezasOnly = useMemo(
    () => piezas.filter((p) => p.tipo !== "herraje"),
    [piezas],
  );
  const herrajesOnly = useMemo(
    () => piezas.filter((p) => p.tipo === "herraje"),
    [piezas],
  );

  const totals = useMemo(() => {
    const total = piezas.reduce((acc, p) => acc + p.precio * p.cantidad, 0);
    return { piezas: piezasOnly.length, herrajes: herrajesOnly.length, total };
  }, [piezas, piezasOnly, herrajesOnly]);

  const [editState, setEditState] = useState<EditState | null>(null);
  const [addState, setAddState] = useState<AddState>(emptyAdd);
  const [deleteTarget, setDeleteTarget] = useState<Pieza | null>(null);
  const [planosOpen, setPlanosOpen] = useState(false);
  const [planosSelected, setPlanosSelected] = useState<Set<number>>(new Set());
  const [model3dOpen, setModel3dOpen] = useState<Pieza | null>(null);

  const editDialogRef = useRef<HTMLDialogElement>(null);
  const addDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const planosDialogRef = useRef<HTMLDialogElement>(null);
  const model3dDialogRef = useRef<HTMLDialogElement>(null);

  // Preload silencioso de GLBs: en cuanto haya piezas estructurales, lanza FreeCAD
  // en background para que al pulsar "Ver modelo 3D" ya estén listos.
  useEffect(() => {
    if (preloadRef.current) return;
    if (piezasOnly.length === 0) return;
    if (!Number.isFinite(proyectoId)) return;
    preloadRef.current = true;
    triggerGlbs()
      .then((result) => {
        const ready = new Set(
          result.piezas.filter((x) => x.glb_url).map((x) => x.pieza_id),
        );
        setGlbReady(ready);
      })
      .catch(() => {
        // Silencio: el flujo manual desde el ojo dispara su propio toast si falla.
        preloadRef.current = false;
      });
  }, [piezasOnly.length, proyectoId, triggerGlbs]);

  useEffect(() => {
    const d = editDialogRef.current;
    if (!d) return;
    if (editState) {
      if (!d.open) d.showModal();
    } else if (d.open) d.close();
  }, [editState]);
  useEffect(() => {
    const d = addDialogRef.current;
    if (!d) return;
    if (addState.step === "type" && addState.tipo === null && d.open) return;
    if (!d.open) return;
  }, [addState]);
  useEffect(() => {
    const d = deleteDialogRef.current;
    if (!d) return;
    if (deleteTarget && !d.open) d.showModal();
    if (!deleteTarget && d.open) d.close();
  }, [deleteTarget]);
  useEffect(() => {
    const d = planosDialogRef.current;
    if (!d) return;
    if (planosOpen && !d.open) d.showModal();
    if (!planosOpen && d.open) d.close();
  }, [planosOpen]);
  useEffect(() => {
    const d = model3dDialogRef.current;
    if (!d) return;
    if (model3dOpen && !d.open) d.showModal();
    if (!model3dOpen && d.open) d.close();
  }, [model3dOpen]);

  function openAdd() {
    setAddState({ ...emptyAdd });
    addDialogRef.current?.showModal();
  }
  function closeAdd() {
    addDialogRef.current?.close();
    setAddState({ ...emptyAdd });
  }

  function openEdit(p: Pieza) {
    setEditState({
      piezaId: p.id,
      tipo: p.tipo,
      cylinder: isCylinder(p),
      nombre: p.nombre ?? "",
      material: p.material,
      cantidad: String(p.cantidad),
      ancho: p.tipo === "herraje" ? "" : mmToCm(p.ancho).toString(),
      alto: p.tipo === "herraje" ? "" : mmToCm(p.alto).toString(),
      grosor: p.tipo === "herraje" ? "" : mmToCm(p.grosor).toString(),
      diametro: p.tipo === "herraje" ? "" : mmToCm(p.radio * 2).toString(),
      precioUd: p.precio.toFixed(2),
      descripcion: p.descripcion ?? "",
    });
  }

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
          onClick={() => {
            if (confirm("¿Salir del proyecto sin guardar?"))
              navigate("/proyectos");
          }}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <i className="ph ph-sign-out" /> Salir
        </button>
      </header>

      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-8">
            <StepIndicator current="piezas" />
          </div>

          <div className="mb-6">
            <h1 className="mb-2 text-3xl font-bold tracking-tight">
              Lista de piezas y herrajes
            </h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              Revisa cada elemento, edita lo que no encaje y añade lo que falte
              antes de generar el presupuesto.
            </p>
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
              Este proyecto aún no tiene piezas. Pulsa “Añadir pieza o herraje”
              para empezar.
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
                    <Th align="center">Modelo 3D</Th>
                    <th className="h-11 w-20" aria-label="Acciones"></th>
                  </tr>
                </thead>
                <tbody>
                  {[...piezasOnly, ...herrajesOnly].map((p, i, arr) => (
                    <PiezaRow
                      key={p.id}
                      pieza={p}
                      isLast={i === arr.length - 1}
                      onEdit={() => openEdit(p)}
                      onDelete={() => setDeleteTarget(p)}
                      onViewModel={async () => {
                        setModel3dOpen(p);
                        if (glbReady.has(p.id)) return;
                        // Si el preload ya está en marcha, el visor muestra el fallback
                        // mientras tanto y se actualiza solo cuando termine.
                        if (glbsMut.isPending) return;
                        const toastId = toast.loading("Generando .glb con FreeCAD…");
                        try {
                          const result = await glbsMut.mutateAsync();
                          const ready = new Set(
                            result.piezas.filter((x) => x.glb_url).map((x) => x.pieza_id),
                          );
                          setGlbReady(ready);
                          toast.success(`${ready.size} modelos 3D listos`, { id: toastId });
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Error generando GLBs",
                            { id: toastId },
                          );
                        }
                      }}
                      onDownloadModel={async () => {
                        try {
                          if (!glbReady.has(p.id)) {
                            const result = await glbsMut.mutateAsync();
                            setGlbReady(
                              new Set(
                                result.piezas.filter((x) => x.glb_url).map((x) => x.pieza_id),
                              ),
                            );
                          }
                          const url = glbUrlForPieza(proyectoId, p.id);
                          const res = await fetch(url);
                          if (!res.ok) throw new Error("GLB no disponible");
                          const blob = await res.blob();
                          const dlUrl = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = dlUrl;
                          a.download = `${(p.nombre ?? `pieza-${p.id}`).replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.glb`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(dlUrl);
                          toast.success(".glb descargado");
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Error descargando GLB",
                          );
                        }
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button
            type="button"
            onClick={openAdd}
            className="mb-6 inline-flex h-14 w-full items-center justify-center gap-2 rounded-md border border-dashed border-input bg-card text-sm font-semibold transition-colors hover:bg-accent"
          >
            <i className="ph-bold ph-plus" /> Añadir pieza o herraje
          </button>

          <div className="mb-3 flex items-center gap-5 rounded-lg border border-border bg-card p-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <i className="ph-duotone ph-printer text-2xl text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="mb-1 text-base font-semibold">Generar planos</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Crea los planos de corte de cada pieza con cotas y plantillas,
                listos para el taller. Opcional: puedes generar el presupuesto
                sin pasar por este paso.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPlanosSelected(new Set(piezasOnly.map((p) => p.id)));
                setPlanosOpen(true);
              }}
              disabled={piezasOnly.length === 0}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <i className="ph-bold ph-printer" /> Generar planos
            </button>
          </div>

          <EmbeddedAssistant proyectoId={proyectoId} />

          <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <i className="ph ph-info mt-0.5 shrink-0 text-lg" />
              <p className="leading-relaxed">
                La IA propone, tú decides. Puedes editar medidas, material o
                cantidad de cualquier pieza pulsando{" "}
                <span className="font-semibold">«Editar»</span>, o añadir las
                que falten.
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
          <i className="ph-bold ph-arrow-left" /> Volver a la foto
        </button>
        <div className="flex-1 text-center text-sm text-muted-foreground">
          {totals.piezas} pieza{totals.piezas === 1 ? "" : "s"} ·{" "}
          {totals.herrajes} herraje{totals.herrajes === 1 ? "" : "s"} ·{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {fmtEur(totals.total)}
          </span>{" "}
          en materiales
        </div>
        <button
          type="button"
          onClick={() => navigate(`/proyecto/${id}/presupuesto`)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Generar presupuesto <i className="ph-bold ph-arrow-right" />
        </button>
      </footer>

      <EditPieceDialog
        ref={editDialogRef}
        state={editState}
        onChange={setEditState}
        onClose={() => setEditState(null)}
        onSave={async (s) => {
          const patch: PiezaPatch = {
            nombre: s.nombre.trim() || undefined,
            cantidad: parseInt(s.cantidad, 10) || 1,
          };
          if (s.tipo === "herraje") {
            patch.precio = parseFloat(s.precioUd.replace(",", ".")) || 0;
            patch.descripcion = s.descripcion.trim() || null;
          } else if (s.cylinder) {
            const d = parseFloat(s.diametro);
            const h = parseFloat(s.alto);
            if (!d || !h) {
              toast.error("Comprueba las dimensiones");
              return;
            }
            patch.material = s.material;
            patch.radio = cmToMm(d / 2);
            patch.ancho = cmToMm(d);
            patch.grosor = cmToMm(d);
            patch.alto = cmToMm(h);
            patch.precio = priceCylinderCm(d, h, s.material);
          } else {
            const w = parseFloat(s.ancho);
            const t = parseFloat(s.grosor);
            const h = parseFloat(s.alto);
            if (!w || !t || !h) {
              toast.error("Comprueba las dimensiones");
              return;
            }
            patch.material = s.material;
            patch.radio = 0;
            patch.ancho = cmToMm(w);
            patch.grosor = cmToMm(t);
            patch.alto = cmToMm(h);
            patch.precio = priceBoxCm(w, t, h, s.material);
          }
          try {
            await updateMut.mutateAsync({ piezaId: s.piezaId, patch });
            toast.success("Pieza actualizada");
            setEditState(null);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Error al guardar");
          }
        }}
      />

      <AddPieceDialog
        ref={addDialogRef}
        state={addState}
        onChange={setAddState}
        onClose={closeAdd}
        onSave={async (s) => {
          if (!s.tipo) return;
          const cantidad = parseInt(s.cantidad, 10) || 1;
          const nombre = s.nombre.trim();
          if (!nombre) {
            toast.error("Ponle un nombre");
            return;
          }
          let payload: PiezaCreate;
          if (s.tipo === "hardware") {
            const precio = parseFloat(s.precioUd.replace(",", ".")) || 0;
            payload = {
              tipo: "herraje",
              nombre,
              cantidad,
              precio,
              material: "acero",
              ancho: 0,
              alto: 0,
              grosor: 0,
              radio: 0,
              descripcion: s.descripcion.trim() || null,
            };
          } else if (s.tipo === "cylinder") {
            const d = parseFloat(s.diametro);
            const h = parseFloat(s.alto);
            if (!d || !h) {
              toast.error("Comprueba las dimensiones");
              return;
            }
            payload = {
              tipo: "pieza",
              nombre,
              cantidad,
              material: s.material,
              ancho: cmToMm(d),
              alto: cmToMm(h),
              grosor: cmToMm(d),
              radio: cmToMm(d / 2),
              precio: priceCylinderCm(d, h, s.material),
              descripcion: null,
            };
          } else {
            const w = parseFloat(s.ancho);
            const t = parseFloat(s.grosor);
            const h = parseFloat(s.alto);
            if (!w || !t || !h) {
              toast.error("Comprueba las dimensiones");
              return;
            }
            payload = {
              tipo: "pieza",
              nombre,
              cantidad,
              material: s.material,
              ancho: cmToMm(w),
              alto: cmToMm(h),
              grosor: cmToMm(t),
              radio: 0,
              precio: priceBoxCm(w, t, h, s.material),
              descripcion: null,
            };
          }
          try {
            await createMut.mutateAsync(payload);
            toast.success("Pieza añadida");
            closeAdd();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Error al añadir");
          }
        }}
      />

      <dialog
        ref={deleteDialogRef}
        onClose={() => setDeleteTarget(null)}
        className="m-auto max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
      >
        <div className="px-6 pt-6 pb-2">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
            <i className="ph-duotone ph-warning text-xl text-destructive" />
          </div>
          <h2 className="mb-1 text-lg font-semibold">¿Eliminar esta pieza?</h2>
          <p className="text-sm text-muted-foreground">
            La pieza{" "}
            <strong className="text-foreground">
              {deleteTarget?.nombre ?? ""}
            </strong>{" "}
            desaparecerá de la lista. Esta acción no se puede deshacer.
          </p>
        </div>
        <footer className="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!deleteTarget) return;
              try {
                await deleteMut.mutateAsync(deleteTarget.id);
                toast.info("Pieza eliminada");
                setDeleteTarget(null);
              } catch (e) {
                toast.error(
                  e instanceof Error ? e.message : "Error al eliminar",
                );
              }
            }}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90"
          >
            <i className="ph ph-trash" /> Eliminar
          </button>
        </footer>
      </dialog>

      <PlanosDialog
        ref={planosDialogRef}
        piezas={piezasOnly}
        selected={planosSelected}
        onToggle={(piezaId, checked) =>
          setPlanosSelected((prev) => {
            const next = new Set(prev);
            if (checked) next.add(piezaId);
            else next.delete(piezaId);
            return next;
          })
        }
        onToggleAll={(checked) =>
          setPlanosSelected(
            checked ? new Set(piezasOnly.map((p) => p.id)) : new Set(),
          )
        }
        onClose={() => setPlanosOpen(false)}
        generating={planosMut.isPending}
        generatingLabel={planosLabel}
        onGenerate={async () => {
          if (planosSelected.size === 0) return;
          const toastId = toast.loading("Generando planos con FreeCAD…");
          try {
            const { pdf_url } = await planosMut.mutateAsync();
            // Descarga directa via Content-Disposition del backend (no blob).
            // Los blob downloads desaparecen a veces en Windows (Defender,
            // redireccion de OneDrive); un <a href=URL> nativo es mas fiable.
            const a = document.createElement("a");
            a.href = pdf_url;
            a.download = `${(projectName || "planos").replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            toast.success("Planos generados", { id: toastId });
            setPlanosOpen(false);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Error generando planos", {
              id: toastId,
            });
          }
        }}
      />

      <Model3DDialog
        ref={model3dDialogRef}
        pieza={model3dOpen}
        glbUrl={
          model3dOpen && glbReady.has(model3dOpen.id)
            ? glbUrlForPieza(proyectoId, model3dOpen.id)
            : null
        }
        onClose={() => setModel3dOpen(null)}
      />
    </>
  );
}

function Th({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "right" | "center";
}) {
  const alignCls =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";
  return (
    <th
      className={`h-11 px-4 align-middle text-xs font-semibold tracking-wider text-muted-foreground uppercase ${alignCls}`}
    >
      {children}
    </th>
  );
}

function PiezaRow({
  pieza,
  isLast,
  onEdit,
  onDelete,
  onViewModel,
  onDownloadModel,
}: {
  pieza: Pieza;
  isLast: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onViewModel: () => void;
  onDownloadModel: () => void;
}) {
  const isH = pieza.tipo === "herraje";
  const total = pieza.precio * pieza.cantidad;
  return (
    <tr
      className={[
        "group transition-colors hover:bg-muted/30",
        !isLast ? "border-b border-border" : "",
        isH ? "bg-muted/20" : "",
      ].join(" ")}
    >
      <td className="p-4 align-middle font-medium">
        <div className="flex items-center gap-2">
          <i
            className={[
              "shrink-0 text-base text-muted-foreground",
              isH
                ? "ph ph-wrench"
                : pieza.radio > 0
                  ? "ph ph-cylinder"
                  : "ph ph-cube",
            ].join(" ")}
          />
          <span>{pieza.nombre ?? "—"}</span>
        </div>
      </td>
      <td className="p-4 align-middle text-muted-foreground tabular-nums">
        {dimsLabel(pieza)}
      </td>
      <td className="p-4 align-middle">
        {isH ? pieza.descripcion || "Acero" : materialLabel(pieza.material)}
      </td>
      <td className="p-4 text-right align-middle tabular-nums">
        {pieza.cantidad}
      </td>
      <td className="p-4 text-right align-middle text-muted-foreground tabular-nums">
        {fmtEur(pieza.precio)}
      </td>
      <td className="p-4 text-right align-middle font-semibold tabular-nums">
        {fmtEur(total)}
      </td>
      <td className="p-4 text-center align-middle">
        {isH ? (
          <span className="text-sm text-muted-foreground">—</span>
        ) : (
          <div className="inline-flex items-center justify-center gap-1">
            <IconButton title="Ver modelo 3D" onClick={onViewModel}>
              <i className="ph ph-eye text-base" />
            </IconButton>
            <IconButton title="Descargar .glb" onClick={onDownloadModel}>
              <i className="ph ph-download-simple text-base" />
            </IconButton>
          </div>
        )}
      </td>
      <td className="p-4 align-middle opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <div className="flex justify-end gap-1">
          <IconButton title="Editar" onClick={onEdit}>
            <i className="ph ph-pencil-simple text-base" />
          </IconButton>
          <IconButton title="Eliminar" onClick={onDelete} destructive>
            <i className="ph ph-trash text-base" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

function IconButton({
  children,
  title,
  onClick,
  destructive = false,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={[
        "inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors",
        destructive
          ? "hover:bg-destructive/10 hover:text-destructive"
          : "hover:bg-accent hover:text-foreground",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

const MaterialSelect = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
  >
    {MATERIAL_VALUES.map((m) => (
      <option key={m} value={m}>
        {materialLabel(m)}
      </option>
    ))}
  </select>
);

const FieldNumber = ({
  label,
  value,
  onChange,
  step = "0.1",
  unit = "cm",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step?: string;
  unit?: string;
}) => (
  <label className="block">
    <span className="mb-1 block text-xs font-medium text-muted-foreground">
      {label}
    </span>
    <div className="relative">
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-md border border-input bg-background px-3 pr-12 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      />
      <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
        {unit}
      </span>
    </div>
  </label>
);

const EditPieceDialog = forwardLikeRef<
  HTMLDialogElement,
  {
    state: EditState | null;
    onChange: (s: EditState | null) => void;
    onClose: () => void;
    onSave: (s: EditState) => Promise<void> | void;
  }
>(({ state, onChange, onClose, onSave }, ref) => {
  const livePrice = useMemo(() => {
    if (!state) return 0;
    if (state.tipo === "herraje")
      return parseFloat(state.precioUd.replace(",", ".")) || 0;
    const mat = state.material;
    if (state.cylinder) {
      const d = parseFloat(state.diametro);
      const h = parseFloat(state.alto);
      if (!d || !h) return 0;
      return priceCylinderCm(d, h, mat);
    }
    const w = parseFloat(state.ancho);
    const t = parseFloat(state.grosor);
    const h = parseFloat(state.alto);
    if (!w || !t || !h) return 0;
    return priceBoxCm(w, t, h, mat);
  }, [state]);

  const qty = state ? parseInt(state.cantidad, 10) || 1 : 1;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-full max-w-lg rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
    >
      {state ? (
        <>
          <header className="flex items-start justify-between px-6 pt-6 pb-2">
            <div>
              <h2 className="text-lg font-semibold">
                Editar {state.tipo === "herraje" ? "herraje" : "pieza"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Ajusta los datos. El precio se recalcula automáticamente.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
            >
              <i className="ph ph-x text-lg" />
            </button>
          </header>

          <div className="space-y-4 px-6 py-4">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">
                Nombre
              </span>
              <input
                type="text"
                disabled={true}
                value={state.nombre}
                onChange={(e) => onChange({ ...state, nombre: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none opacity-50"
              />
            </label>

            {state.tipo !== "herraje" && state.cylinder ? (
              <div className="grid grid-cols-2 gap-3">
                <FieldNumber
                  label="Diámetro"
                  value={state.diametro}
                  onChange={(v) => onChange({ ...state, diametro: v })}
                />
                <FieldNumber
                  label="Alto"
                  value={state.alto}
                  onChange={(v) => onChange({ ...state, alto: v })}
                />
              </div>
            ) : state.tipo !== "herraje" ? (
              <div className="grid grid-cols-3 gap-3">
                <FieldNumber
                  label="Ancho"
                  value={state.ancho}
                  onChange={(v) => onChange({ ...state, ancho: v })}
                />
                <FieldNumber
                  label="Alto"
                  value={state.alto}
                  onChange={(v) => onChange({ ...state, alto: v })}
                />
                <FieldNumber
                  label="Grosor"
                  value={state.grosor}
                  onChange={(v) => onChange({ ...state, grosor: v })}
                />
              </div>
            ) : null}

            <div
              className={`grid gap-3 ${state.tipo === "herraje" ? "grid-cols-1" : "grid-cols-2"}`}
            >
              {state.tipo !== "herraje" && (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-muted-foreground">
                    Material
                  </span>
                  <MaterialSelect
                    value={state.material}
                    onChange={(v) => onChange({ ...state, material: v })}
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Cantidad
                </span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={state.cantidad}
                  onChange={(e) =>
                    onChange({ ...state, cantidad: e.target.value })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                />
              </label>
            </div>

            {state.tipo === "herraje" && (
              <>
                <FieldNumber
                  label="Precio unidad"
                  value={state.precioUd}
                  onChange={(v) => onChange({ ...state, precioUd: v })}
                  step="0.01"
                  unit="€"
                />
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-muted-foreground">
                    Descripción
                  </span>
                  <input
                    type="text"
                    value={state.descripcion}
                    onChange={(e) =>
                      onChange({ ...state, descripcion: e.target.value })
                    }
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  />
                </label>
              </>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 text-sm">
              <div>
                <span className="text-xs text-muted-foreground">
                  Precio ud.
                </span>
                <div className="font-semibold tabular-nums">
                  {fmtEur(livePrice)}
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-muted-foreground">
                  Precio total ({qty})
                </span>
                <div className="font-semibold tabular-nums">
                  {fmtEur(livePrice * qty)}
                </div>
              </div>
            </div>
          </div>

          <footer className="flex justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void onSave(state)}
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Guardar
            </button>
          </footer>
        </>
      ) : null}
    </dialog>
  );
});

const AddPieceDialog = forwardLikeRef<
  HTMLDialogElement,
  {
    state: AddState;
    onChange: (s: AddState) => void;
    onClose: () => void;
    onSave: (s: AddState) => Promise<void> | void;
  }
>(({ state, onChange, onClose, onSave }, ref) => {
  const livePrice = useMemo(() => {
    if (!state.tipo) return 0;
    if (state.tipo === "hardware")
      return parseFloat(state.precioUd.replace(",", ".")) || 0;
    if (state.tipo === "cylinder") {
      const d = parseFloat(state.diametro);
      const h = parseFloat(state.alto);
      if (!d || !h) return 0;
      return priceCylinderCm(d, h, state.material);
    }
    const w = parseFloat(state.ancho);
    const t = parseFloat(state.grosor);
    const h = parseFloat(state.alto);
    if (!w || !t || !h) return 0;
    return priceBoxCm(w, t, h, state.material);
  }, [state]);

  const qty = parseInt(state.cantidad, 10) || 1;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-full max-w-lg rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
    >
      <header className="flex items-start justify-between px-6 pt-6 pb-2">
        <div>
          <h2 className="text-lg font-semibold">Añadir pieza o herraje</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {state.step === "type"
              ? "¿Qué quieres añadir?"
              : state.tipo === "panel"
                ? "Pieza rectangular · dimensiones y material"
                : state.tipo === "cylinder"
                  ? "Pieza redonda · diámetro, alto y material"
                  : "Herraje · indica precio manualmente"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
        >
          <i className="ph ph-x text-lg" />
        </button>
      </header>

      {state.step === "type" ? (
        <div className="space-y-2 px-6 py-4">
          {(["panel", "cylinder", "hardware"] as const).map((t) => {
            const label =
              t === "panel"
                ? "Pieza rectangular"
                : t === "cylinder"
                  ? "Pieza redonda"
                  : "Herraje";
            const desc =
              t === "panel"
                ? "Panel, balda, lateral, trasero…"
                : t === "cylinder"
                  ? "Pata redonda, dowel, listón cilíndrico"
                  : "Tornillo, escuadra, bisagra, pomo…";
            const icon =
              t === "panel"
                ? "ph-cube"
                : t === "cylinder"
                  ? "ph-cylinder"
                  : "ph-wrench";
            return (
              <button
                key={t}
                type="button"
                onClick={() => onChange({ ...state, step: "form", tipo: t })}
                className="flex w-full items-center gap-3 rounded-md border border-input bg-background p-3 text-left transition-colors hover:bg-accent"
              >
                <i className={`ph-duotone ${icon} text-2xl text-primary`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{label}</div>
                  <div className="text-xs text-muted-foreground">{desc}</div>
                </div>
                <i className="ph ph-caret-right text-muted-foreground" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4 px-6 py-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Nombre
            </span>
            <input
              type="text"
              value={state.nombre}
              autoFocus
              placeholder={
                state.tipo === "panel"
                  ? "Ej. Lateral izquierdo"
                  : state.tipo === "cylinder"
                    ? "Ej. Pata redonda"
                    : "Ej. Bisagra 50 mm"
              }
              onChange={(e) => onChange({ ...state, nombre: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          </label>

          {state.tipo === "panel" && (
            <div className="grid grid-cols-3 gap-3">
              <FieldNumber
                label="Ancho"
                value={state.ancho}
                onChange={(v) => onChange({ ...state, ancho: v })}
              />
              <FieldNumber
                label="Alto"
                value={state.alto}
                onChange={(v) => onChange({ ...state, alto: v })}
              />
              <FieldNumber
                label="Grosor"
                value={state.grosor}
                onChange={(v) => onChange({ ...state, grosor: v })}
              />
            </div>
          )}
          {state.tipo === "cylinder" && (
            <div className="grid grid-cols-2 gap-3">
              <FieldNumber
                label="Diámetro"
                value={state.diametro}
                onChange={(v) => onChange({ ...state, diametro: v })}
              />
              <FieldNumber
                label="Alto"
                value={state.alto}
                onChange={(v) => onChange({ ...state, alto: v })}
              />
            </div>
          )}

          <div
            className={`grid gap-3 ${state.tipo === "hardware" ? "grid-cols-1" : "grid-cols-2"}`}
          >
            {state.tipo !== "hardware" && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Material
                </span>
                <MaterialSelect
                  value={state.material}
                  onChange={(v) => onChange({ ...state, material: v })}
                />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">
                Cantidad
              </span>
              <input
                type="number"
                min={1}
                max={999}
                value={state.cantidad}
                onChange={(e) =>
                  onChange({ ...state, cantidad: e.target.value })
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              />
            </label>
          </div>

          {state.tipo === "hardware" && (
            <>
              <FieldNumber
                label="Precio unidad"
                value={state.precioUd}
                onChange={(v) => onChange({ ...state, precioUd: v })}
                step="0.01"
                unit="€"
              />
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Descripción (opcional)
                </span>
                <input
                  type="text"
                  value={state.descripcion}
                  onChange={(e) =>
                    onChange({ ...state, descripcion: e.target.value })
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                />
              </label>
            </>
          )}

          <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 text-sm">
            <div>
              <span className="text-xs text-muted-foreground">Precio ud.</span>
              <div className="font-semibold tabular-nums">
                {fmtEur(livePrice)}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-muted-foreground">
                Precio total ({qty})
              </span>
              <div className="font-semibold tabular-nums">
                {fmtEur(livePrice * qty)}
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="flex justify-between gap-2 border-t border-border bg-muted/30 px-6 py-4">
        {state.step === "form" ? (
          <button
            type="button"
            onClick={() => onChange({ ...state, step: "type", tipo: null })}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <i className="ph ph-arrow-left" /> Volver
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            Cancelar
          </button>
          {state.step === "form" && (
            <button
              type="button"
              onClick={() => void onSave(state)}
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Añadir
            </button>
          )}
        </div>
      </footer>
    </dialog>
  );
});

const PlanosDialog = forwardLikeRef<
  HTMLDialogElement,
  {
    piezas: Pieza[];
    selected: Set<number>;
    generating?: boolean;
    generatingLabel?: string;
    onToggle: (id: number, checked: boolean) => void;
    onToggleAll: (checked: boolean) => void;
    onClose: () => void;
    onGenerate: () => void;
  }
>(({ piezas, selected, generating = false, generatingLabel, onToggle, onToggleAll, onClose, onGenerate }, ref) => {
  const allChecked =
    piezas.length > 0 && piezas.every((p) => selected.has(p.id));
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-full max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
    >
      <header className="flex items-start justify-between px-6 pt-6 pb-2">
        <div>
          <h2 className="text-lg font-semibold">Generar planos de corte</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Elige las piezas a incluir. Por cada una se generará un PDF con
            cotas y plantilla.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
        >
          <i className="ph ph-x text-lg" />
        </button>
      </header>
      <div className="px-6 py-3">
        <label className="mb-2 flex cursor-pointer items-center gap-2.5 rounded-md bg-muted/40 px-3 py-2.5">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => onToggleAll(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-primary"
          />
          <span className="text-sm font-semibold">Seleccionar todas</span>
        </label>
        <ul className="space-y-1">
          {piezas.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 hover:bg-muted/40">
                <span className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={(e) => onToggle(p.id, e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                  <i
                    className={`text-muted-foreground ${p.radio > 0 ? "ph ph-cylinder" : "ph ph-cube"}`}
                  />
                  <span className="text-sm">{p.nombre ?? "—"}</span>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  × {p.cantidad}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-3 px-3 text-xs text-muted-foreground">
          <i className="ph ph-info align-[-2px]" /> Los herrajes no necesitan
          plano de corte.
        </p>
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-border bg-muted/30 px-6 py-4">
        <span className="text-xs text-muted-foreground">
          {selected.size} pieza{selected.size === 1 ? "" : "s"} seleccionada
          {selected.size === 1 ? "" : "s"}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={selected.size === 0 || generating}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? (
              <>
                <i className="ph-bold ph-circle-notch animate-spin" />{" "}
                {generatingLabel ?? "Generando…"}
              </>
            ) : (
              <>
                <i className="ph-bold ph-printer" /> Generar planos
              </>
            )}
          </button>
        </div>
      </footer>
    </dialog>
  );
});

const Model3DDialog = forwardLikeRef<
  HTMLDialogElement,
  { pieza: Pieza | null; glbUrl: string | null; onClose: () => void }
>(({ pieza, glbUrl, onClose }, ref) => (
  <dialog
    ref={ref}
    onClose={onClose}
    className="m-auto w-full max-w-2xl rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
  >
    <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h2 className="truncate text-base leading-tight font-semibold">
          {pieza?.nombre ?? "Modelo 3D"}
        </h2>
        <p className="mt-1 truncate text-xs text-muted-foreground tabular-nums">
          {pieza ? `${dimsLabel(pieza)} · ${materialLabel(pieza.material)}` : "—"}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent"
      >
        <i className="ph ph-x text-base" />
      </button>
    </header>
    <div className="mx-5 aspect-[4/3] overflow-hidden rounded-md border border-border bg-muted/30">
      {pieza ? (
        <Pieza3DViewer pieza={pieza} glbUrl={glbUrl} />
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Selecciona una pieza
        </div>
      )}
    </div>
    <div className="mx-5 mt-3 text-xs text-muted-foreground">
      <i className="ph ph-info align-[-2px]" /> Arrastra para rotar · rueda para zoom
    </div>
    <footer className="flex items-center justify-end gap-2 px-5 pt-3 pb-5">
      {glbUrl ? (
        <a
          href={glbUrl}
          download={`${(pieza?.nombre ?? "pieza").replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.glb`}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
        >
          <i className="ph-bold ph-download-simple" /> Descargar .glb
        </a>
      ) : (
        <span className="text-xs text-muted-foreground">
          El .glb estará disponible cuando termine FreeCAD
        </span>
      )}
      <button
        type="button"
        onClick={onClose}
        className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Cerrar
      </button>
    </footer>
  </dialog>
));

function EmbeddedAssistant({ proyectoId }: { proyectoId: number }) {
  const chatMut = useChat(proyectoId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesRef.current?.scrollTo({
      top: messagesRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, chatMut.isPending]);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || chatMut.isPending) return;
    const history = messages;
    setMessages((m) => [...m, { role: "user", content: q }]);
    setInput("");
    try {
      const reply = await chatMut.mutateAsync({ question: q, history });
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error en el asistente");
      setMessages((m) => m.slice(0, -1));
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void ask(input);
  }

  const suggestions = [
    "No tengo M6, ¿me sirven los M8?",
    "¿Contrachapado o DM para el trasero?",
    "¿Alternativas al roble?",
  ];

  return (
    <div
      className="relative mb-6 overflow-hidden rounded-xl p-5 shadow-sm"
      style={{
        background:
          "linear-gradient(135deg, #ffffff 0%, #fff5ec 60%, #ffe1c8 100%)",
        border: "1px solid #f7d6b8",
        color: "#421104",
      }}
    >
      <div
        className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full opacity-50"
        style={{
          background: "radial-gradient(circle, #ffc89a 0%, transparent 65%)",
        }}
      />
      <div className="relative mb-1.5 flex items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          style={{ background: "rgba(243, 71, 0, 0.15)" }}
        >
          <i
            className="ph-fill ph-sparkle text-sm"
            style={{ color: "#f34700" }}
          />
        </div>
        <h3
          className="text-base font-semibold tracking-tight"
          style={{ color: "#421104" }}
        >
          Asistente OpenWood
        </h3>
      </div>
      <p
        className="relative mb-4 text-sm leading-relaxed"
        style={{ color: "#6b3318" }}
      >
        Dudas sobre materiales, herrajes o equivalencias. No edita tus piezas.
      </p>

      {messages.length > 0 || chatMut.isPending ? (
        <div
          ref={messagesRef}
          className="relative mb-3 flex max-h-[480px] flex-col gap-3 overflow-y-auto pr-1"
          style={{
            scrollbarWidth: "thin",
            scrollbarColor: "rgba(66,17,4,0.25) transparent",
          }}
        >
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <div
                  className="max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-sm leading-relaxed"
                  style={{ background: "#f34700", color: "#fff" }}
                >
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={i} className="flex justify-start">
                <div
                  className="max-w-[85%] rounded-2xl rounded-bl-sm px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap"
                  style={{
                    background: "#ffffff",
                    border: "1px solid rgba(243,71,0,0.18)",
                    color: "#421104",
                  }}
                >
                  {m.content}
                </div>
              </div>
            ),
          )}
          {chatMut.isPending && (
            <div className="flex justify-start">
              <div
                className="rounded-2xl rounded-bl-sm px-3.5 py-2.5"
                style={{
                  background: "#ffffff",
                  border: "1px solid rgba(243,71,0,0.18)",
                }}
              >
                <span className="inline-flex gap-1">
                  <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                  <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                  <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="relative mb-3 flex flex-col items-end gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void ask(s)}
              className="max-w-full rounded-full px-3.5 py-1.5 text-left text-xs font-medium transition-colors"
              style={{
                background: "rgba(255,255,255,0.85)",
                border: "1px solid rgba(243,71,0,0.25)",
                color: "#421104",
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="relative flex w-full items-center gap-2 rounded-full px-2 py-1.5"
        style={{
          background: "#ffffff",
          border: "1px solid rgba(243,71,0,0.25)",
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          type="text"
          placeholder="Escribe tu pregunta..."
          autoComplete="off"
          disabled={chatMut.isPending}
          className="flex-1 border-0 bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:ring-0"
          style={{ color: "#421104" }}
        />
        <button
          type="submit"
          disabled={chatMut.isPending || !input.trim()}
          aria-label="Enviar"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50"
          style={{ background: "#f34700" }}
        >
          <i className="ph-bold ph-paper-plane-tilt text-sm text-white" />
        </button>
      </form>
    </div>
  );
}

// Helper: mimic React.forwardRef without importing it as a named symbol (avoids unused-import lint)
import { forwardRef as forwardLikeRef } from "react";
