import { jsPDF } from "jspdf";
import QRCode from "qrcode";

export type LabelProduct = {
  id: string;
  nameData?: string | null;
  nameAr?: string | null;
  nameEn?: string | null;
  is_active?: boolean;
};

export const LABEL_SIZE = [60, 40] as const;
const ORIGIN = "https://ufukalbasra.com";
const QR_MARGIN = 4;

export function productLabelUrl(id: string) {
  return new URL("/products/" + encodeURIComponent(id), ORIGIN).href;
}

export function productLabelName(product: LabelProduct, ar = true) {
  return product.nameData?.trim() || (ar ? product.nameAr?.trim() || product.nameEn?.trim() : product.nameEn?.trim() || product.nameAr?.trim()) || product.id;
}

export function productLabelQr(id: string) {
  return QRCode.create(productLabelUrl(id), { errorCorrectionLevel: "M" }).modules;
}

function wrap(value: string, width: number, measure: (text: string) => number) {
  const lines: string[] = [];
  let line = "";
  for (const token of value.split(/\s+/u)) {
    const next = line ? line + " " + token : token;
    if (measure(next) <= width) { line = next; continue; }
    if (line) lines.push(line);
    line = "";
    for (const character of token) {
      if (line && measure(line + character) > width) { lines.push(line); line = ""; }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function createProductLabelsPdf(products: readonly LabelProduct[], ar = true, progress?: (p: number) => void) {
  if (!products.length) throw new Error("Empty label batch");
  const pdf = new jsPDF({ unit: "mm", format: [...LABEL_SIZE], orientation: "landscape", compress: true, precision: 4 });
  const canvas = document.createElement("canvas");
  // Roughly 203 dpi at the physical size, the same resolution as common direct thermal printers.
  canvas.width = 204;
  canvas.height = 272;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  try {
    for (let i = 0; i < products.length; i++) {
      const item = products[i];
      if (i) pdf.addPage([...LABEL_SIZE], "landscape");
      const matrix = productLabelQr(item.id);
      const cell = 30 / (matrix.size + 2 * QR_MARGIN);
      const startX = 2 + cell * QR_MARGIN;
      const startY = 5 + cell * QR_MARGIN;
      pdf.setFillColor(0, 0, 0);
      // Draw vector runs rather than interpolating a raster QR; preserve the four-module quiet zone.
      for (let row = 0; row < matrix.size; row++) {
        for (let col = 0; col < matrix.size;) {
          if (!matrix.get(row, col)) { col++; continue; }
          const start = col++;
          while (col < matrix.size && matrix.get(row, col)) col++;
          pdf.rect(startX + start * cell, startY + row * cell, (col - start) * cell, cell, "F");
        }
      }
      const title = productLabelName(item, ar);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = /^[^\p{L}]*\p{Script=Arabic}/u.test(title) ? "rtl" : "ltr";
      let font = 28;
      let lines: string[];
      do {
        ctx.font = `bold ${font}px Arial, sans-serif`;
        lines = wrap(title, 192, value => ctx.measureText(value).width);
        if (lines.length * font * 1.23 <= 252 || font <= 18) break;
        font -= 2;
      } while (font >= 18);
      const lineHeight = font * 1.23;
      const max = Math.floor(252 / lineHeight);
      if (lines.length > max) {
        lines = lines.slice(0, max);
        let last = lines[max - 1];
        while (last && ctx.measureText(last + "…").width > 192) last = last.slice(0, -1);
        lines[max - 1] = last + "…";
      }
      lines.forEach((line, index) => ctx.fillText(line, 102, 136 + (index - (lines.length - 1) / 2) * lineHeight));
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 33, 3, 25, 34, `label-${i}`, "FAST");
      if (i % 16 === 0 || i === products.length - 1) {
        progress?.(Math.round((i + 1) * 100 / products.length));
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }
    return pdf;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
