import { jsPDF } from "jspdf";
import { materialLabel, type Pieza } from "shared/furniture-schemas";

const MM_PER_CM = 10;

function mmToCm(mm: number): number {
  return Math.round((mm / MM_PER_CM) * 10) / 10;
}

function fmtDim(mm: number): string {
  return `${mmToCm(mm).toFixed(1)} cm`;
}

function dibujarVistasBox(
  doc: jsPDF,
  pieza: Pieza,
  origin: { x: number; y: number; w: number; h: number },
) {
  const length = pieza.ancho;
  const width = pieza.grosor;
  const height = pieza.alto;
  const maxMm = Math.max(length, width, height) || 1;

  const gap = 12;
  const cellW = (origin.w - gap) / 2;
  const cellH = (origin.h - gap) / 2;

  const scale = Math.min((cellW - 24) / maxMm, (cellH - 24) / maxMm, 0.35);
  const labelStyle = () => {
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(80);
  };
  const titleStyle = () => {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(40);
  };

  const drawCell = (
    cellX: number,
    cellY: number,
    title: string,
    w: number,
    h: number,
    hLabel: string,
    vLabel: string,
  ) => {
    titleStyle();
    doc.text(title, cellX + 4, cellY + 6);
    const innerX = cellX + (cellW - w * scale) / 2;
    const innerY = cellY + (cellH - h * scale) / 2 + 4;
    doc.setDrawColor(40);
    doc.setLineWidth(0.4);
    doc.rect(innerX, innerY, w * scale, h * scale);
    labelStyle();
    doc.text(hLabel, innerX + (w * scale) / 2, innerY + h * scale + 5, { align: "center" });
    doc.text(
      vLabel,
      innerX - 3,
      innerY + (h * scale) / 2,
      { align: "right", angle: 90 } as never,
    );
  };

  drawCell(origin.x, origin.y, "Vista frontal", length, height, fmtDim(length), fmtDim(height));
  drawCell(
    origin.x + cellW + gap,
    origin.y,
    "Vista lateral",
    width,
    height,
    fmtDim(width),
    fmtDim(height),
  );
  drawCell(
    origin.x,
    origin.y + cellH + gap,
    "Vista superior (planta)",
    length,
    width,
    fmtDim(length),
    fmtDim(width),
  );

  // Isométrica simple (caja en perspectiva caballera)
  const isoX = origin.x + cellW + gap;
  const isoY = origin.y + cellH + gap;
  titleStyle();
  doc.text("Isométrica", isoX + 4, isoY + 6);
  const ix = isoX + cellW / 2 - (length * scale) / 2;
  const iy = isoY + cellH / 2 - (height * scale) / 2 + 4;
  const dx = width * scale * 0.5;
  const dy = -width * scale * 0.3;
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  const w2 = length * scale;
  const h2 = height * scale;
  doc.rect(ix, iy, w2, h2);
  doc.line(ix, iy, ix + dx, iy + dy);
  doc.line(ix + w2, iy, ix + w2 + dx, iy + dy);
  doc.line(ix + w2, iy + h2, ix + w2 + dx, iy + h2 + dy);
  doc.line(ix + dx, iy + dy, ix + w2 + dx, iy + dy);
  doc.line(ix + w2 + dx, iy + dy, ix + w2 + dx, iy + h2 + dy);
}

function dibujarVistasCylinder(
  doc: jsPDF,
  pieza: Pieza,
  origin: { x: number; y: number; w: number; h: number },
) {
  const diameter = pieza.radio * 2;
  const height = pieza.alto;
  const maxMm = Math.max(diameter, height) || 1;

  const gap = 12;
  const cellW = (origin.w - gap) / 2;
  const cellH = origin.h - 8;
  const scale = Math.min((cellW - 24) / maxMm, (cellH - 24) / maxMm, 0.5);

  const titleStyle = () => {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(40);
  };
  const labelStyle = () => {
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(80);
  };

  // Vista frontal (rectángulo)
  titleStyle();
  doc.text("Vista frontal", origin.x + 4, origin.y + 6);
  const fx = origin.x + (cellW - diameter * scale) / 2;
  const fy = origin.y + (cellH - height * scale) / 2 + 4;
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  doc.rect(fx, fy, diameter * scale, height * scale);
  labelStyle();
  doc.text(`Ø ${fmtDim(diameter)}`, fx + (diameter * scale) / 2, fy + height * scale + 5, {
    align: "center",
  });
  doc.text(
    fmtDim(height),
    fx - 3,
    fy + (height * scale) / 2,
    { align: "right", angle: 90 } as never,
  );

  // Vista superior (círculo)
  titleStyle();
  doc.text("Vista superior", origin.x + cellW + gap + 4, origin.y + 6);
  const cx = origin.x + cellW + gap + cellW / 2;
  const cy = origin.y + cellH / 2 + 4;
  doc.setDrawColor(40);
  doc.circle(cx, cy, (diameter * scale) / 2);
  doc.setFillColor(40, 40, 40);
  doc.circle(cx, cy, 0.6, "F");
  labelStyle();
  doc.text(`Ø ${fmtDim(diameter)}`, cx, cy + (diameter * scale) / 2 + 5, { align: "center" });
}

function escribirHeader(doc: jsPDF, pieza: Pieza, page: number, pages: number) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(20);
  doc.text(pieza.nombre ?? "Pieza", 15, 18);

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(110);
  doc.text(
    `${pieza.radio > 0 ? "Cilindro" : "Caja"} · ${materialLabel(pieza.material)} · x${pieza.cantidad}`,
    15,
    24,
  );

  doc.setFontSize(9);
  doc.text(`Hoja ${page} / ${pages}`, w - 15, 18, { align: "right" });
  doc.setDrawColor(220);
  doc.setLineWidth(0.3);
  doc.line(15, 28, w - 15, 28);
}

function escribirCotas(doc: jsPDF, pieza: Pieza) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const startY = h - 38;
  doc.setDrawColor(220);
  doc.line(15, startY, w - 15, startY);
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(20);
  doc.text("Cotas", 15, startY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(60);
  const lines =
    pieza.radio > 0
      ? [
          `Diámetro: ${fmtDim(pieza.radio * 2)}`,
          `Altura: ${fmtDim(pieza.alto)}`,
        ]
      : [
          `Largo: ${fmtDim(pieza.ancho)}`,
          `Ancho: ${fmtDim(pieza.grosor)}`,
          `Alto: ${fmtDim(pieza.alto)}`,
        ];
  lines.forEach((line, i) => {
    doc.text(line, 15 + (i % 3) * 60, startY + 15 + Math.floor(i / 3) * 6);
  });
  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(
    "Plano generado por OpenWood · Las cotas pueden requerir ajuste en taller.",
    15,
    h - 8,
  );
}

export function generarPlanosPDF(piezas: Pieza[]): Blob {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  piezas.forEach((pieza, idx) => {
    if (idx > 0) doc.addPage("a4", "landscape");
    escribirHeader(doc, pieza, idx + 1, piezas.length);
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    const origin = { x: 15, y: 35, w: w - 30, h: h - 75 };
    if (pieza.radio > 0) {
      dibujarVistasCylinder(doc, pieza, origin);
    } else {
      dibujarVistasBox(doc, pieza, origin);
    }
    escribirCotas(doc, pieza);
  });
  return doc.output("blob");
}

export function descargarPlanos(piezas: Pieza[], proyectoNombre: string) {
  if (piezas.length === 0) return;
  const blob = generarPlanosPDF(piezas);
  const safeName = proyectoNombre.replace(/[^a-z0-9-]+/gi, "-").replace(/-+/g, "-").toLowerCase();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName || "planos"}-planos.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
