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

const MARGIN = 16;

export function nombreFichero(nombre: string): string {
  const ascii = (nombre ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const slug = ascii
    .trim()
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
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

function detectLogoFormat(dataUrl: string): "PNG" | "JPEG" | null {
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) return "JPEG";
  return null;
}

function agrupar(piezas: Pieza[]) {
  const estr = { count: 0, subtotal: 0, materiales: [] as string[] };
  const herr = { count: 0, subtotal: 0, materiales: [] as string[] };
  for (const p of piezas) {
    const g = p.radio > 0 ? herr : estr;
    g.count += p.cantidad;
    g.subtotal += p.precio * p.cantidad;
    if (p.material && !g.materiales.includes(p.material)) g.materiales.push(p.material);
  }
  return { estr, herr };
}

class DossierBuilder {
  doc = new jsPDF({ unit: "mm", format: "a4" });
  pageWidth = this.doc.internal.pageSize.getWidth();
  y = MARGIN;

  drawText(text: string, x: number, align: "left" | "right" = "left") {
    this.doc.text(text, x, this.y, align === "right" ? { align: "right" } : undefined);
  }

  drawRowKeyValue(label: string, valor: number) {
    this.drawText(label, MARGIN);
    this.drawText(fmt(valor), this.pageWidth - MARGIN, "right");
    this.y += 5;
  }

  drawSeparator() {
    this.doc.line(MARGIN, this.y, this.pageWidth - MARGIN, this.y);
  }

  setHeading(size: number) {
    this.doc.setFontSize(size);
    this.doc.setFont("helvetica", "bold");
  }

  setBody() {
    this.doc.setFontSize(10);
    this.doc.setFont("helvetica", "normal");
  }

  writeTallerLogo(taller: DossierTaller): boolean {
    const f = taller.logo ? detectLogoFormat(taller.logo) : null;
    if (!f || !taller.logo) return false;
    try {
      this.doc.addImage(taller.logo, f, MARGIN, this.y, 22, 22);
      return true;
    } catch {
      return false;
    }
  }

  writeTallerHeader(taller: DossierTaller) {
    const hasLogo = this.writeTallerLogo(taller);
    const textX = hasLogo ? MARGIN + 26 : MARGIN;
    this.setHeading(16);
    this.doc.text(taller.workshopName || taller.userName || "Taller", textX, this.y + 6);
    this.setBody();
    const contactLine = [taller.phone, taller.email].filter(Boolean).join(" · ");
    const lineas = [taller.userName, taller.address, contactLine].filter(
      (s) => s && s.trim() !== "",
    );
    let ly = this.y + 12;
    for (const linea of lineas) {
      this.doc.text(linea, textX, ly);
      ly += 5;
    }
    this.y += 28;
  }

  writeFallbackTitulo() {
    this.setHeading(16);
    this.doc.text("Presupuesto", MARGIN, this.y + 6);
    this.y += 14;
  }

  writeProyecto(proyecto: DossierProyecto) {
    this.setHeading(18);
    this.doc.text(proyecto.nombre || "Proyecto", MARGIN, this.y);
    this.setBody();
    const fecha = fechaLarga(proyecto.created_at || new Date().toISOString());
    this.drawText(`Fecha: ${fecha}`, this.pageWidth - MARGIN, "right");
    this.y += 8;
  }

  writeCliente(cliente: DossierCliente) {
    this.setHeading(12);
    this.drawText("Cliente", MARGIN);
    this.y += 5;
    this.setBody();
    const datos = [
      cliente.nombre,
      cliente.email ?? "",
      cliente.telefono ?? "",
      cliente.direccion ?? "",
    ].filter((s) => s.trim() !== "");
    for (const linea of datos) {
      this.drawText(linea, MARGIN);
      this.y += 5;
    }
    this.y += 3;
  }

  writeGrupo(label: string, subtotal: number) {
    const lines = this.doc.splitTextToSize(label, this.pageWidth - MARGIN * 2 - 35) as string[];
    this.doc.text(lines, MARGIN, this.y);
    this.drawText(fmt(subtotal), this.pageWidth - MARGIN, "right");
    this.y += lines.length * 5;
  }

  writeGrupoIfAny(g: { count: number; subtotal: number; materiales: string[] }, singular: string, plural: string) {
    if (g.count === 0) return;
    const noun = g.count === 1 ? singular : plural;
    const mats = g.materiales.join(", ") || "—";
    this.writeGrupo(`${g.count} ${noun} (${mats})`, g.subtotal);
  }

  writePiezas(piezas: Pieza[]) {
    const { estr, herr } = agrupar(piezas);
    this.setHeading(12);
    this.drawText("Resumen de piezas", MARGIN);
    this.y += 5;
    this.setBody();
    this.writeGrupoIfAny(estr, "pieza estructural", "piezas estructurales");
    this.writeGrupoIfAny(herr, "herraje", "herrajes");
    if (estr.count === 0 && herr.count === 0) {
      this.drawText("Sin piezas registradas.", MARGIN);
      this.y += 5;
    }
    this.y += 3;
    this.drawSeparator();
    this.y += 6;
  }

  writeDesglose(p: DossierPresupuesto) {
    this.setHeading(12);
    this.drawText("Desglose de costes", MARGIN);
    this.y += 6;
    this.setBody();
    this.drawRowKeyValue("Subtotal materiales", p.subtotalMateriales);
    this.drawRowKeyValue(
      `Mano de obra (${p.horasMo} h × ${fmt(p.tarifaMo)})`,
      p.horasMo * p.tarifaMo,
    );
    this.drawRowKeyValue("Acabado", p.acabado);
    this.drawRowKeyValue("Transporte e instalación", p.transporte);
    if (p.otro && p.otro.nombre.trim() !== "") {
      this.drawRowKeyValue(p.otro.nombre, p.otro.valor);
    }
    this.drawSeparator();
    this.y += 5;
    this.drawRowKeyValue("Subtotal", p.subtotalSinIva);
    this.drawRowKeyValue("IVA (21%)", p.iva);
    this.y += 2;
    this.setHeading(14);
    this.drawText("Total IVA incluido", MARGIN);
    this.drawText(fmt(p.total), this.pageWidth - MARGIN, "right");
  }

  build(args: DossierArgs): Blob {
    if (args.taller) this.writeTallerHeader(args.taller);
    else this.writeFallbackTitulo();
    this.doc.setDrawColor(180);
    this.drawSeparator();
    this.y += 8;
    this.writeProyecto(args.proyecto);
    if (args.cliente) this.writeCliente(args.cliente);
    this.writePiezas(args.piezas);
    this.writeDesglose(args.presupuesto);
    return this.doc.output("blob");
  }
}

export function generarDossierPDF(args: DossierArgs): Blob {
  return new DossierBuilder().build(args);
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
