import { jsPDF } from "jspdf";
import type { Pieza } from "shared/furniture-schemas";

import { fmtEur } from "@/lib/format";

export type DossierTaller = {
  userName: string;
  workshopName: string;
  phone: string;
  email: string;
  address: string;
  logo: string;
};

export type DossierCliente = {
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
};

export type DossierProyecto = {
  nombre: string;
  created_at: string;
};

export type DossierPresupuesto = {
  horasMo: number;
  tarifaMo: number;
  acabado: number;
  transporte: number;
  otro: { nombre: string; valor: number } | null;
  subtotalMateriales: number;
  subtotalSinIva: number;
  iva: number;
  total: number;
};

export type DossierArgs = {
  proyecto: DossierProyecto;
  cliente: DossierCliente | null;
  taller: DossierTaller | null;
  piezas: Pieza[];
  presupuesto: DossierPresupuesto;
};

// === Página A4 y márgenes (en mm), siguiendo dossier.html ===
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 14;
const MARGIN_TOP = 18;
const MARGIN_BOTTOM = 14;
const CONTENT_W = PAGE_W - 2 * MARGIN_X;

type RGB = [number, number, number];

const COLOR: Record<
  | "brandDark"
  | "brandOrange"
  | "text"
  | "muted"
  | "border"
  | "tableHeader"
  | "tableTotalRow"
  | "logoPlaceholder"
  | "white",
  RGB
> = {
  brandDark: [66, 17, 4],
  brandOrange: [243, 71, 0],
  text: [31, 31, 31],
  muted: [107, 107, 107],
  border: [229, 229, 229],
  tableHeader: [245, 240, 235],
  tableTotalRow: [235, 229, 221],
  logoPlaceholder: [217, 217, 217],
  white: [255, 255, 255],
};

export function nombreFichero(nombre: string): string {
  const ascii = (nombre ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const slug = ascii
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (slug || "presupuesto") + ".pdf";
}

function fmt(n: number): string {
  return fmtEur(n).replace(/\s/g, " ");
}

function fechaLarga(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function detectLogoFormat(dataUrl: string): "PNG" | "JPEG" | null {
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (
    dataUrl.startsWith("data:image/jpeg") ||
    dataUrl.startsWith("data:image/jpg")
  )
    return "JPEG";
  return null;
}

function agrupar(piezas: Pieza[]) {
  const estructurales = { count: 0, subtotal: 0 };
  const herrajes = { count: 0, subtotal: 0 };
  for (const p of piezas) {
    const g = p.tipo === "herraje" ? herrajes : estructurales;
    g.count += p.cantidad;
    g.subtotal += p.precio * p.cantidad;
  }
  return { estructurales, herrajes };
}

class DossierRenderer {
  doc: jsPDF;

  constructor() {
    this.doc = new jsPDF({ unit: "mm", format: "a4" });
    this.doc.setFont("helvetica", "normal");
  }

  // === helpers de estilo ===
  setFill(c: RGB) {
    this.doc.setFillColor(c[0], c[1], c[2]);
  }
  setDraw(c: RGB) {
    this.doc.setDrawColor(c[0], c[1], c[2]);
  }
  setColor(c: RGB) {
    this.doc.setTextColor(c[0], c[1], c[2]);
  }
  setBody(size = 10) {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(size);
  }
  setBold(size: number) {
    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(size);
  }
  hr(y: number) {
    this.setDraw(COLOR.border);
    this.doc.setLineWidth(0.2);
    this.doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
  }

  /**
   * Pinta el logo del taller dentro de un rectángulo virtual `maxW × maxH`
   * preservando su relación de aspecto. Si no hay logo válido, no dibuja nada
   * (sin placeholder, sin texto).
   *
   * `anchor` controla cómo se posiciona la imagen cuando su tamaño efectivo
   * es menor que el rectángulo: "left" pega a la izquierda (workshop card),
   * "right" pega a la derecha (header).
   *
   * Devuelve las dimensiones realmente dibujadas, o `null` si no se pintó.
   */
  drawLogo(
    x: number,
    y: number,
    maxW: number,
    maxH: number,
    logo: string | null | undefined,
    anchor: "left" | "right" = "left",
  ): { width: number; height: number } | null {
    if (!logo) return null;
    const f = detectLogoFormat(logo);
    if (!f) return null;
    try {
      const props = this.doc.getImageProperties(logo);
      const ratio = props.width / props.height;
      let w = maxW;
      let h = maxH;
      if (ratio > maxW / maxH) {
        // imagen más ancha que el cuadro → ajustar por ancho
        h = maxW / ratio;
      } else {
        // imagen más alta (o igual) → ajustar por alto
        w = maxH * ratio;
      }
      const drawX = anchor === "right" ? x + maxW - w : x;
      this.doc.addImage(logo, f, drawX, y, w, h);
      return { width: w, height: h };
    } catch {
      return null;
    }
  }

  // === Página 1 ===
  renderPage1(args: DossierArgs) {
    const logoW = 32;
    const logoH = 20;
    let y = MARGIN_TOP;

    // Título grande "Presupuesto Estimado" en color marca
    this.setColor(COLOR.brandDark);
    this.setBold(30);
    this.doc.text("Presupuesto", MARGIN_X, y + 10);
    this.doc.text("Estimado", MARGIN_X, y + 21);

    // Logo del taller (sólo si existe, manteniendo proporción)
    this.drawLogo(
      PAGE_W - MARGIN_X - logoW,
      y,
      logoW,
      logoH,
      args.taller?.logo,
      "right",
    );

    y += 28;
    this.hr(y);
    y += 8;

    // Fila Cliente + Total card
    const colGap = 8;
    const colW = (CONTENT_W - colGap) / 2;
    const clienteX = MARGIN_X;
    const totalX = MARGIN_X + colW + colGap;

    // Cliente
    this.setColor(COLOR.text);
    this.setBold(13);
    this.doc.text("Información Cliente", clienteX, y + 4);

    const c = args.cliente;
    const labels = ["Nombre:", "Email:", "Teléfono:"];
    const values = [c?.nombre || "—", c?.email || "—", c?.telefono || "—"];
    const lineH = 5.5;
    for (let i = 0; i < 3; i++) {
      const ly = y + 12 + i * lineH;
      this.setColor(COLOR.text);
      this.setBold(10);
      this.doc.text(labels[i], clienteX, ly);
      this.setBody(10);
      this.doc.text(values[i], clienteX + 18, ly);
    }

    // Total card (marrón + barra naranja)
    const cardH = 32;
    this.setFill(COLOR.brandDark);
    this.doc.roundedRect(totalX, y, colW, cardH, 1.5, 1.5, "F");
    this.setFill(COLOR.brandOrange);
    this.doc.rect(totalX, y, 3, cardH, "F");

    this.setBody(10);
    this.setColor(COLOR.white);
    this.doc.text("Presupuesto total:", totalX + colW - 5, y + 7, {
      align: "right",
    });
    this.setBold(22);
    this.setColor(COLOR.white);
    this.doc.text(fmt(args.presupuesto.total), totalX + colW - 5, y + 20, {
      align: "right",
    });
    this.setBody(9);
    this.setColor(COLOR.white);
    this.doc.text(
      `Fecha: ${fechaLarga(args.proyecto.created_at)}`,
      totalX + colW - 5,
      y + 27,
      { align: "right" },
    );

    y += cardH + 10;

    // Tabla Piezas
    y = this.drawPiezasTable(y, args);
    y += 8;

    // Tabla Otros costes
    this.drawOtrosTable(y, args);

    // Footer común
    this.drawFooter(args);
  }

  drawSectionTitle(y: number, title: string): number {
    this.setColor(COLOR.text);
    this.setBold(13);
    this.doc.text(title, MARGIN_X, y + 4);
    return y + 8;
  }

  drawPiezasTable(yStart: number, args: DossierArgs): number {
    let y = this.drawSectionTitle(yStart, "Piezas");

    const colDescX = MARGIN_X + 4;
    const qtyCenterX = MARGIN_X + CONTENT_W * 0.68;
    const totalRightX = PAGE_W - MARGIN_X - 4;

    // Header row
    const headerH = 8;
    this.setFill(COLOR.tableHeader);
    this.doc.rect(MARGIN_X, y, CONTENT_W, headerH, "F");
    this.setBold(9.5);
    this.setColor(COLOR.text);
    this.doc.text("Descripción", colDescX, y + 5.5);
    this.doc.text("Cantidad", qtyCenterX, y + 5.5, { align: "center" });
    this.doc.text("Coste Total", totalRightX, y + 5.5, { align: "right" });
    y += headerH;

    const { estructurales, herrajes } = agrupar(args.piezas);
    const rows: Array<{ desc: string; qty: number; total: number }> = [];
    if (estructurales.count > 0)
      rows.push({
        desc: "Piezas estructurales",
        qty: estructurales.count,
        total: estructurales.subtotal,
      });
    if (herrajes.count > 0)
      rows.push({
        desc: "Herrajes",
        qty: herrajes.count,
        total: herrajes.subtotal,
      });

    const rowH = 9;
    this.setBody(10);
    if (rows.length === 0) {
      this.setColor(COLOR.muted);
      this.doc.text("Sin piezas registradas", colDescX, y + 6);
      y += rowH;
    } else {
      for (const r of rows) {
        this.setDraw(COLOR.border);
        this.doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
        this.setColor(COLOR.text);
        this.doc.text(r.desc, colDescX, y + 6);
        this.doc.text(String(r.qty), qtyCenterX, y + 6, { align: "center" });
        this.doc.text(fmt(r.total), totalRightX, y + 6, { align: "right" });
        y += rowH;
      }
    }

    // Total row
    this.setDraw(COLOR.border);
    this.doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
    this.setFill(COLOR.tableTotalRow);
    this.doc.rect(MARGIN_X, y, CONTENT_W, rowH, "F");
    this.setBold(10);
    this.setColor(COLOR.text);
    this.doc.text("Total", qtyCenterX, y + 6, { align: "center" });
    this.doc.text(fmt(args.presupuesto.subtotalMateriales), totalRightX, y + 6, {
      align: "right",
    });
    y += rowH;

    return y;
  }

  drawOtrosTable(yStart: number, args: DossierArgs): number {
    let y = this.drawSectionTitle(yStart, "Otros costes");

    const p = args.presupuesto;
    const totalMo = p.horasMo * p.tarifaMo;
    const rows: Array<{ desc: string; detalle: string; total: number }> = [];
    if (totalMo > 0)
      rows.push({
        desc: "Mano de obra",
        detalle: `${p.horasMo} h × ${fmt(p.tarifaMo)}/h`,
        total: totalMo,
      });
    if (p.acabado > 0)
      rows.push({ desc: "Acabados", detalle: "", total: p.acabado });
    if (p.transporte > 0)
      rows.push({
        desc: "Transporte e instalación",
        detalle: "",
        total: p.transporte,
      });
    if (p.otro)
      rows.push({ desc: p.otro.nombre, detalle: "", total: p.otro.valor });

    const subtotalOtros = rows.reduce((acc, r) => acc + r.total, 0);

    const colDescX = MARGIN_X + 4;
    const detalleX = MARGIN_X + CONTENT_W * 0.42;
    const totalRightX = PAGE_W - MARGIN_X - 4;

    // Header row
    const headerH = 8;
    this.setFill(COLOR.tableHeader);
    this.doc.rect(MARGIN_X, y, CONTENT_W, headerH, "F");
    this.setBold(9.5);
    this.setColor(COLOR.text);
    this.doc.text("Descripción", colDescX, y + 5.5);
    this.doc.text("Coste Total", totalRightX, y + 5.5, { align: "right" });
    y += headerH;

    const rowH = 9;
    this.setBody(10);
    if (rows.length === 0) {
      this.setColor(COLOR.muted);
      this.doc.text("Sin otros costes añadidos", colDescX, y + 6);
      y += rowH;
    } else {
      for (const r of rows) {
        this.setDraw(COLOR.border);
        this.doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
        this.setColor(COLOR.text);
        this.setBody(10);
        this.doc.text(r.desc, colDescX, y + 6);
        if (r.detalle) {
          this.setColor(COLOR.muted);
          this.doc.text(r.detalle, detalleX, y + 6);
        }
        this.setColor(COLOR.text);
        this.doc.text(fmt(r.total), totalRightX, y + 6, { align: "right" });
        y += rowH;
      }
    }

    // Total row
    this.setDraw(COLOR.border);
    this.doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
    this.setFill(COLOR.tableTotalRow);
    this.doc.rect(MARGIN_X, y, CONTENT_W, rowH, "F");
    this.setBold(10);
    this.setColor(COLOR.text);
    this.doc.text("Total", detalleX, y + 6);
    this.doc.text(fmt(subtotalOtros), totalRightX, y + 6, { align: "right" });
    y += rowH;

    return y;
  }

  drawFooter(args: DossierArgs) {
    const t = args.taller;
    const email = t?.email?.trim();
    const phone = t?.phone?.trim();
    if (!email && !phone) return;
    const footerY = PAGE_H - MARGIN_BOTTOM;
    this.hr(footerY - 6);
    this.setBody(9.5);
    this.setColor(COLOR.muted);
    const parts: string[] = [];
    if (email) parts.push(email);
    if (phone) parts.push(phone);
    this.doc.text(parts.join("      ·      "), PAGE_W / 2, footerY - 1, {
      align: "center",
    });
  }

  // === Página 2 ===
  renderPage2(args: DossierArgs) {
    this.doc.addPage();
    const logoW = 32;
    const logoH = 20;
    let y = MARGIN_TOP;

    // Header: sólo logo a la derecha (si existe)
    this.drawLogo(
      PAGE_W - MARGIN_X - logoW,
      y,
      logoW,
      logoH,
      args.taller?.logo,
      "right",
    );
    y += 28;
    this.hr(y);
    y += 10;

    // Bloque Subtotal + IVA con borde
    const p = args.presupuesto;
    const blockH = 26;
    this.setDraw(COLOR.border);
    this.doc.setLineWidth(0.3);
    this.doc.roundedRect(MARGIN_X, y, CONTENT_W, blockH, 1.5, 1.5, "S");
    this.doc.line(
      MARGIN_X,
      y + blockH / 2,
      MARGIN_X + CONTENT_W,
      y + blockH / 2,
    );
    this.setBody(10.5);
    this.setColor(COLOR.text);
    this.doc.text("Subtotal", MARGIN_X + 8, y + 8.5);
    this.doc.text(fmt(p.subtotalSinIva), PAGE_W - MARGIN_X - 8, y + 8.5, {
      align: "right",
    });
    this.doc.text("IVA (21 %)", MARGIN_X + 8, y + blockH / 2 + 8.5);
    this.doc.text(fmt(p.iva), PAGE_W - MARGIN_X - 8, y + blockH / 2 + 8.5, {
      align: "right",
    });
    y += blockH + 5;

    // Total final destacado (marrón + barra naranja)
    const totalH = 16;
    this.setFill(COLOR.brandDark);
    this.doc.roundedRect(MARGIN_X, y, CONTENT_W, totalH, 1.5, 1.5, "F");
    this.setFill(COLOR.brandOrange);
    this.doc.rect(MARGIN_X, y, 3, totalH, "F");
    this.setColor(COLOR.white);
    this.setBold(14);
    this.doc.text("Total", MARGIN_X + 10, y + 10.5);
    this.setBold(16);
    this.doc.text(fmt(p.total), PAGE_W - MARGIN_X - 8, y + 10.5, {
      align: "right",
    });
    y += totalH + 12;

    this.hr(y);
    y += 12;

    // Tarjeta del taller
    if (args.taller) {
      const cardLogoMaxW = 50;
      const cardLogoMaxH = 40;
      const logoBox = this.drawLogo(
        MARGIN_X,
        y,
        cardLogoMaxW,
        cardLogoMaxH,
        args.taller.logo,
        "left",
      );
      // Si no hay logo no dejamos hueco vacío; el texto se pega al margen.
      const textX = logoBox ? MARGIN_X + cardLogoMaxW + 10 : MARGIN_X;

      const persona = args.taller.userName?.trim() || "";
      const empresa = args.taller.workshopName?.trim() || "";
      // Línea principal: nombre persona; si no hay, usamos la empresa
      const principal = persona || empresa || "Tu taller";
      this.setColor(COLOR.text);
      this.setBold(12);
      this.doc.text(principal, textX, y + 7);
      let ly = y + 13;
      // Subtítulo con el nombre de la empresa cuando tenemos los dos
      if (persona && empresa) {
        this.setBody(10.5);
        this.setColor(COLOR.muted);
        this.doc.text(empresa, textX, ly);
        ly += 5;
      }
      this.setBody(10.5);
      this.setColor(COLOR.text);
      const lines = [
        args.taller.email,
        args.taller.phone,
        args.taller.address,
      ]
        .map((s) => (s ?? "").trim())
        .filter((s) => s !== "");
      for (const line of lines) {
        this.doc.text(line, textX, ly);
        ly += 5;
      }
    }

    this.drawFooter(args);
  }

  build(args: DossierArgs): Blob {
    this.renderPage1(args);
    this.renderPage2(args);
    return this.doc.output("blob");
  }
}

export function generarDossierPDF(args: DossierArgs): Blob {
  return new DossierRenderer().build(args);
}

export function descargarBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
