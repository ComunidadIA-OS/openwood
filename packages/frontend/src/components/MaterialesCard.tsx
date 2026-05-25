import { Link } from "react-router";

import { fmtEur } from "@/lib/format";
import type { Grupo } from "@/lib/materiales";

export default function MaterialesCard({
  proyectoId,
  estructurales,
  herrajes,
  subtotal,
}: {
  proyectoId: string | undefined;
  estructurales: Grupo;
  herrajes: Grupo;
  subtotal: number;
}) {
  const hayPiezas = estructurales.count > 0 || herrajes.count > 0;
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <MaterialesHeader proyectoId={proyectoId} />
      {hayPiezas ? (
        <MaterialesTable estructurales={estructurales} herrajes={herrajes} subtotal={subtotal} />
      ) : (
        <MaterialesEmpty proyectoId={proyectoId} />
      )}
    </div>
  );
}

function MaterialesHeader({ proyectoId }: { proyectoId: string | undefined }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-6 py-4">
      <div>
        <h2 className="text-base font-semibold">Materiales</h2>
        <p className="text-xs text-muted-foreground">Calculados desde la lista de piezas</p>
      </div>
      <Link
        to={`/proyecto/${proyectoId}/lista-piezas`}
        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <i className="ph ph-pencil-simple" />
        Editar piezas
      </Link>
    </div>
  );
}

function MaterialesTable({
  estructurales,
  herrajes,
  subtotal,
}: {
  estructurales: Grupo;
  herrajes: Grupo;
  subtotal: number;
}) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {estructurales.count > 0 && (
          <GrupoRow
            grupo={estructurales}
            singular="pieza estructural"
            plural="piezas estructurales"
            hasNext={herrajes.count > 0}
          />
        )}
        {herrajes.count > 0 && (
          <GrupoRow grupo={herrajes} singular="herraje" plural="herrajes" hasNext={false} />
        )}
      </tbody>
      <tfoot className="border-t border-border bg-muted/40">
        <tr>
          <td colSpan={2} className="px-6 py-3 text-sm font-semibold">
            Subtotal materiales
          </td>
          <td className="px-6 py-3 text-right font-semibold tabular-nums">{fmtEur(subtotal)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function GrupoRow({
  grupo,
  singular,
  plural,
  hasNext,
}: {
  grupo: Grupo;
  singular: string;
  plural: string;
  hasNext: boolean;
}) {
  return (
    <tr className={hasNext ? "border-b border-border" : ""}>
      <td className="px-6 py-3">
        {grupo.count} {grupo.count === 1 ? singular : plural}
      </td>
      <td className="px-6 py-3 text-right text-muted-foreground tabular-nums">
        {grupo.materiales.join(", ")}
      </td>
      <td className="w-32 px-6 py-3 text-right font-medium tabular-nums">
        {fmtEur(grupo.subtotal)}
      </td>
    </tr>
  );
}

function MaterialesEmpty({ proyectoId }: { proyectoId: string | undefined }) {
  return (
    <div className="px-6 py-8 text-center text-sm text-muted-foreground">
      Este proyecto no tiene piezas todavía.{" "}
      <Link
        to={`/proyecto/${proyectoId}/lista-piezas`}
        className="font-medium text-foreground hover:underline"
      >
        Editar piezas
      </Link>
      .
    </div>
  );
}
