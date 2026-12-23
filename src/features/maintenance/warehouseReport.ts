import { jsPDF } from "jspdf";
import { locationLabel, statusLabel, type MaintenanceDevice } from "./model";

const reportTitles = {
  in: "تم إدخال المواد الآتية إلى المخزن",
  out: "تم إخراج هذه المواد من المخزن",
  sent: "تم ارسال هذه المواد",
  received: "تم استلام هذه المواد",
};
export type WarehouseReport = keyof typeof reportTitles | { customTitle: string };
export const maxTitleLength = 120;

const headings = ["ت", "المادة", "السيريل", "المالك والهاتف", "الحالة والموقع", "الملاحظات"];
const widths = [38, 174, 104, 129, 108, 157];
const lineHeight = 21;
const titleLineHeight = 32;
type Row = { cells: string[][]; height: number };

function wrap(value: string, width: number, context: CanvasRenderingContext2D) {
  const lines: string[] = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (context.measureText(candidate).width <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

function paginate(devices: MaintenanceDevice[], context: CanvasRenderingContext2D, bodyHeight: number) {
  const maxLines = Math.floor((bodyHeight - 16) / lineHeight);
  const pages: Row[][] = [[]];
  let remaining = bodyHeight;
  devices.forEach((device, index) => {
    const values = [
      String(index + 1), device.device_name, device.serial_number,
      device.owner_name + "\n" + device.owner_phone,
      statusLabel(device.status) + "\n" + locationLabel(device.location, device.custom_location),
      device.notes.trim() || "—",
    ];
    const columns = values.map((value, column) => wrap(value, widths[column] - 16, context));
    const count = Math.max(...columns.map((lines) => lines.length));
    for (let start = 0; start < count; start += maxLines) {
      const cells = columns.map((lines) => lines.slice(start, start + maxLines));
      if (start) {
        cells[0] = [String(index + 1)];
        if (!cells[1].length) cells[1] = ["تابع المادة " + (index + 1)];
      }
      const height = Math.min(count - start, maxLines) * lineHeight + 16;
      if (remaining < height) {
        pages.push([]);
        remaining = bodyHeight;
      }
      pages[pages.length - 1].push({ cells, height });
      remaining -= height;
    }
  });
  return pages;
}

export async function exportWarehouseReport(devices: MaintenanceDevice[], report: WarehouseReport) {
  if (!devices.length) throw new Error("حدّد مادة واحدة على الأقل");
  const kind = typeof report === "string" ? report : "custom";
  const title = typeof report === "string" ? reportTitles[report] : report.customTitle.trim().replace(/\s+/g, " ");
  if (!title) throw new Error("اكتب عنوان التقرير");
  if (title.length > maxTitleLength) throw new Error(`الحد الأقصى لعنوان التقرير ${maxTitleLength} حرفًا`);
  await document.fonts.ready;
  const pdf = new jsPDF({ format: "a4", unit: "mm", orientation: "portrait", compress: true });
  pdf.setProperties({ title });
  const canvas = document.createElement("canvas");
  canvas.width = 794 * 2;
  canvas.height = 1123 * 2;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("تعذّر إعداد صفحات التقرير");
  context.scale(2, 2);
  context.font = "bold 24px Arial";
  context.direction = "rtl";
  const titleLines = wrap(title, 710, context);
  const tableTop = 172 + (titleLines.length - 1) * titleLineHeight;
  const rowsTop = tableTop + 38;
  context.font = "14px Arial";
  context.textBaseline = "middle";
  const pages = paginate(devices, context, 964 - rowsTop);
  const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Baghdad" });
  const accent = kind === "in" || kind === "received" ? "#115c60" : "#214671";
  const ink = "#16283c";
  function write(value: string, horizontal: number, vertical: number, size: number,
    alignment: CanvasTextAlign = "right", color = ink, bold = false, leftToRight = false) {
    context.font = (bold ? "bold " : "") + size + "px Arial";
    context.fillStyle = color;
    context.textAlign = alignment;
    context.direction = leftToRight ? "ltr" : "rtl";
    context.fillText(value, horizontal, vertical);
  }
  function drawRow(cells: string[][], top: number, height: number, header = false) {
    let right = 752;
    context.strokeStyle = "#bdc9d2";
    context.lineWidth = 0.8;
    cells.forEach((lines, column) => {
      const width = widths[column];
      context.strokeRect(right - width, top, width, height);
      const center = header || column === 0 || column === 2;
      lines.forEach((line, index) => {
        const vertical = top + height / 2 + (index - (lines.length - 1) / 2) * lineHeight;
        write(line, right - (center ? width / 2 : 8), vertical, 14, center ? "center" : "right",
          header ? accent : ink, header, column === 2 || /^[+\d]/.test(line));
      });
      right -= width;
    });
  }
  for (const [pageNumber, rows] of pages.entries()) {
    if (pageNumber) pdf.addPage();
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 794, 1123);
    write("شركة أفق البصرة", 752, 55, 22, "right", accent, true);
    write("قسم الصيانة", 752, 82, 14);
    write(date, 42, 55, 15, "left", ink, false, true);
    write("عدد المواد  " + devices.length, 42, 82, 14, "left");
    context.fillStyle = accent;
    context.fillRect(42, 104, 710, 2);
    titleLines.forEach((line, index) => {
      write(line, 397, 138 + index * titleLineHeight, 24, "center", ink, true);
    });
    context.fillStyle = "#edf2f5";
    context.fillRect(42, tableTop, 710, 38);
    drawRow(headings.map((heading) => [heading]), tableTop, 38, true);
    let top = rowsTop;
    for (const row of rows) {
      drawRow(row.cells, top, row.height);
      top += row.height;
    }
    if (pageNumber === pages.length - 1) {
      write("توقيع المُسلِّم", 747, 997, 15, "right", ink, true);
      write("توقيع المُستلِم", 245, 997, 15, "right", ink, true);
      context.fillStyle = "#8395a1";
      context.fillRect(545, 1032, 202, 1);
      context.fillRect(43, 1032, 202, 1);
    }
    write(`صفحة ${pageNumber + 1} من ${pages.length}`, 397, 1070, 13, "center", "#526575");
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, 210, 297);
  }
  pdf.save(`warehouse-${kind}-${date}.pdf`);
}
