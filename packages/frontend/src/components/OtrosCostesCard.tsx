import { fmtEur } from "@/lib/format";
import { usePresupuestoStore } from "@/stores/presupuesto-store";

export default function OtrosCostesCard() {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold">Otros costes</h2>
        <p className="text-xs text-muted-foreground">
          Rellena solo lo que aplique a este proyecto.
        </p>
      </div>
      <div className="divide-y divide-border">
        <ManoDeObraRow />
        <AcabadoRow />
        <TransporteRow />
        <OtroConceptoRow />
      </div>
      <AddOtroConceptoFooter />
    </div>
  );
}

function ManoDeObraRow() {
  const horasMo = usePresupuestoStore((s) => s.horasMo);
  const tarifaMo = usePresupuestoStore((s) => s.tarifaMo);
  const setField = usePresupuestoStore((s) => s.setField);
  const totalMo = horasMo * tarifaMo;
  return (
    <div className="grid grid-cols-12 items-center gap-3 px-6 py-4">
      <div className="col-span-5 flex items-center gap-2.5">
        <i className="ph-duotone ph-hammer text-xl text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">Mano de obra</p>
          <p className="text-xs text-muted-foreground">Horas estimadas × tu tarifa</p>
        </div>
      </div>
      <div className="col-span-3">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            step={0.5}
            value={horasMo}
            onChange={(e) => setField("horasMo", Number(e.currentTarget.value) || 0)}
            aria-label="Horas de mano de obra"
            className="flex h-9 w-16 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          <span className="text-xs text-muted-foreground">h</span>
          <span className="text-xs text-muted-foreground">×</span>
          <input
            type="number"
            min={0}
            step={1}
            value={tarifaMo}
            onChange={(e) => setField("tarifaMo", Number(e.currentTarget.value) || 0)}
            aria-label="Tarifa por hora"
            className="flex h-9 w-16 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          <span className="text-xs text-muted-foreground">€/h</span>
        </div>
      </div>
      <div className="col-span-4 text-right font-semibold tabular-nums">{fmtEur(totalMo)}</div>
    </div>
  );
}

function AcabadoRow() {
  const acabado = usePresupuestoStore((s) => s.acabado);
  const setField = usePresupuestoStore((s) => s.setField);
  return (
    <div className="grid grid-cols-12 items-center gap-3 px-6 py-4">
      <div className="col-span-5 flex items-center gap-2.5">
        <i className="ph-duotone ph-paint-brush text-xl text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">Acabado</p>
          <p className="text-xs text-muted-foreground">Lijado, barniz, pintura</p>
        </div>
      </div>
      <div className="col-span-3" />
      <div className="col-span-4 text-right">
        <div className="inline-flex h-9 items-center gap-1 rounded-md border border-input bg-background px-2">
          <input
            type="number"
            min={0}
            step={1}
            value={acabado}
            onChange={(e) => setField("acabado", Number(e.currentTarget.value) || 0)}
            aria-label="Coste de acabado"
            className="w-16 bg-transparent text-right text-sm tabular-nums focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">€</span>
        </div>
      </div>
    </div>
  );
}

function TransporteRow() {
  const transporte = usePresupuestoStore((s) => s.transporte);
  const setField = usePresupuestoStore((s) => s.setField);
  return (
    <div className="grid grid-cols-12 items-center gap-3 px-6 py-4">
      <div className="col-span-5 flex items-center gap-2.5">
        <i className="ph-duotone ph-truck text-xl text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">Transporte e instalación</p>
          <p className="text-xs text-muted-foreground">Entrega y montaje en casa del cliente</p>
        </div>
      </div>
      <div className="col-span-3" />
      <div className="col-span-4 text-right">
        <div className="inline-flex h-9 items-center gap-1 rounded-md border border-input bg-background px-2">
          <input
            type="number"
            min={0}
            step={1}
            value={transporte}
            onChange={(e) => setField("transporte", Number(e.currentTarget.value) || 0)}
            aria-label="Coste de transporte"
            className="w-16 bg-transparent text-right text-sm tabular-nums focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">€</span>
        </div>
      </div>
    </div>
  );
}

function OtroConceptoRow() {
  const otro = usePresupuestoStore((s) => s.otro);
  const setOtroNombre = usePresupuestoStore((s) => s.setOtroNombre);
  const setOtroValor = usePresupuestoStore((s) => s.setOtroValor);
  const hideOtro = usePresupuestoStore((s) => s.hideOtro);
  if (!otro.visible) return null;
  return (
    <div className="grid grid-cols-12 items-center gap-3 px-6 py-4">
      <div className="col-span-5 flex items-center gap-2.5">
        <i className="ph-duotone ph-plus-circle text-xl text-muted-foreground" />
        <input
          type="text"
          value={otro.nombre}
          onChange={(e) => setOtroNombre(e.currentTarget.value)}
          placeholder="Concepto"
          aria-label="Nombre del otro concepto"
          className="flex h-9 flex-1 rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </div>
      <div className="col-span-3" />
      <div className="col-span-4 flex items-center justify-end gap-2 text-right">
        <div className="inline-flex h-9 items-center gap-1 rounded-md border border-input bg-background px-2">
          <input
            type="number"
            min={0}
            step={1}
            value={otro.valor}
            onChange={(e) => setOtroValor(Number(e.currentTarget.value) || 0)}
            aria-label="Valor del otro concepto"
            className="w-16 bg-transparent text-right text-sm tabular-nums focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">€</span>
        </div>
        <button
          type="button"
          onClick={hideOtro}
          aria-label="Quitar otro concepto"
          className="text-muted-foreground transition-colors hover:text-destructive"
        >
          <i className="ph ph-x text-base" />
        </button>
      </div>
    </div>
  );
}

function AddOtroConceptoFooter() {
  const visible = usePresupuestoStore((s) => s.otro.visible);
  const showOtro = usePresupuestoStore((s) => s.showOtro);
  if (visible) return null;
  return (
    <div className="border-t border-border bg-muted/20 px-6 py-3">
      <button
        type="button"
        onClick={showOtro}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <i className="ph ph-plus" />
        Añadir otro concepto
      </button>
    </div>
  );
}
