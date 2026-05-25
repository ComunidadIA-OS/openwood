import { fmtEur } from "@/lib/format";
import type { PresupuestoTotales } from "@/lib/presupuesto-calc";

export type TotalCardProps = {
  subtotalMateriales: number;
  totalMo: number;
  acabado: number;
  transporte: number;
  otro: { visible: boolean; nombre: string; valor: number };
  totales: PresupuestoTotales;
};

export default function TotalCard({
  subtotalMateriales,
  totalMo,
  acabado,
  transporte,
  otro,
  totales,
}: TotalCardProps) {
  const otroLabel = otro.nombre.trim() || "Otro";
  const showOtroRow = otro.visible && (otro.valor > 0 || otro.nombre.trim() !== "");
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="space-y-2 px-6 py-4 text-sm">
        <DesgloseRow label="Subtotal materiales" value={subtotalMateriales} />
        <DesgloseRow label="Mano de obra" value={totalMo} />
        <DesgloseRow label="Acabado" value={acabado} />
        <DesgloseRow label="Transporte e instalación" value={transporte} />
        {showOtroRow && <DesgloseRow label={otroLabel} value={otro.valor} />}
      </div>
      <div className="border-t border-border bg-muted/30 px-6 py-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Subtotal</span>
          <span className="font-medium tabular-nums">{fmtEur(totales.subtotalSinIva)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">IVA (21 %)</span>
          <span className="text-muted-foreground tabular-nums">{fmtEur(totales.iva)}</span>
        </div>
      </div>
      <div className="flex items-center justify-between border-t-2 border-foreground bg-card px-6 py-4">
        <span className="text-lg font-bold">Total</span>
        <span className="text-2xl font-bold tabular-nums">{fmtEur(totales.total)}</span>
      </div>
    </div>
  );
}

function DesgloseRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{fmtEur(value)}</span>
    </div>
  );
}
