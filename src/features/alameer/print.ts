import logo from "@/assets/logo.png";
import type { Sheet } from "./documents";
export async function output(sheet: Sheet, win: Window | null) {
  const img = new Image();
  img.src = logo;
  await Promise.all([img.decode(), document.fonts.ready]);
  const pdf = win
    ? null
    : new (await import("jspdf")).jsPDF({ unit: "mm", format: "a4" });
  const canvas = document.createElement("canvas");
  canvas.width = 1588;
  canvas.height = 2246;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("canvas");
  ctx.scale(2, 2);
  ctx.textBaseline = "middle";
  ctx.font = "14px Arial";
  function wrap(s: string, width: number) {
    const lines: string[] = [];
    let line = "";
    for (const word of s.trim().split(/\s+/)) {
      if (line && ctx.measureText(line + " " + word).width > width) {
        lines.push(line);
        line = "";
      }
      if (line) line += " ";
      for (const c of word) {
        if (ctx.measureText(line + c).width > width) {
          lines.push(line);
          line = "";
        }
        line += c;
      }
    }
    return [...lines, line];
  }
  const pages: { cells: string[][]; height: number }[][] = [[]];
  let used = 0;
  sheet.rows.forEach((row, i) => {
    const cells = row.map((value, j) => wrap(value, sheet.widths[j] - 18));
    const height = Math.max(...cells.map((a) => a.length)) * 20 + 16;
    if (height > 780) throw Error("row too tall");
    if (
      used +
        height +
        (i === sheet.rows.length - 1 ? sheet.summary.length * 30 + 48 : 0) >
        780 &&
      used
    ) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push({ cells, height });
    used += height;
  });
  if (used + sheet.summary.length * 30 + 48 > 780) pages.push([]);
  const ink = "#182845",
    brand = "#292969";
  const write = (
    s: string,
    x: number,
    y: number,
    w: number,
    size = 14,
    color = ink,
    bold = false,
    align: CanvasTextAlign = "right",
  ) => {
    ctx.textAlign = align;
    ctx.direction = /^[^\u0600-\u06ff]*$/.test(s) ? "ltr" : "rtl";
    ctx.font = (bold ? "bold " : "") + size + "px Arial";
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, w);
  };
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  const printImages: HTMLImageElement[] = [];
  if (win) {
    win.document.title = sheet.filename;
    const style = win.document.createElement("style");
    style.textContent =
      "@page{size:A4 portrait;margin:0}body{margin:0;background:#ddd}img{width:100%;max-width:210mm;display:block;margin:0 auto;break-after:page}img:last-child{break-after:auto}@media print{img{width:210mm;height:296.8mm}}";
    win.document.head.append(style);
    win.document.body.replaceChildren();
  }
  for (const [index, page] of pages.entries()) {
    rect(0, 0, 794, 1123, "white");
    ctx.drawImage(img, 657, 30, 95, 81);
    write("شركة أفق البصرة", 639, 57, 320, 24, brand, true);
    write("UFUK AL-BASRA", 639, 87, 320, 14, brand, true);
    write(sheet.title, 42, 58, 340, 23, brand, true, "left");
    write(sheet.meta, 42, 89, 320, 15, ink, false, "left");
    rect(42, 124, 710, 3, brand);
    rect(42, 124, 102, 3, "#c52937");
    write(sheet.subtitle, 752, 155, 708, 17, ink, true);
    let y = 182;
    const row = (
      cells: string[][],
      height: number,
      header: boolean,
      odd = false,
    ) => {
      rect(42, y, 710, height, header ? brand : odd ? "#f1f4fa" : "#fff");
      let x = 752;
      cells.forEach((cell, j) => {
        const width = sheet.widths[j];
        cell.forEach((line, k) =>
          write(
            line,
            x - 9,
            y + height / 2 + (k - (cell.length - 1) / 2) * 20,
            width - 18,
            14,
            header ? "white" : ink,
            header,
          ),
        );
        x -= width;
      });
      y += height;
      rect(42, y, 710, 1, "#dce3ee");
    };
    row(
      sheet.headers.map((s) => [s]),
      38,
      true,
    );
    page.forEach((r, j) => row(r.cells, r.height, false, !!(j % 2)));
    if (index === pages.length - 1) {
      y += 14;
      for (const [label, value] of sheet.summary) {
        rect(42, y, 374, 29, "#eef2fa");
        write(label, 404, y + 15, 180, 14, brand, true);
        write(value, 54, y + 15, 160, 14, ink, true, "left");
        y += 30;
      }
      if (sheet.summary.length > 1) {
        write("التوقيع", 747, 955, 120, 14, brand);
        rect(540, 986, 210, 1, "#8290aa");
      }
    }
    rect(42, 1034, 710, 2, brand);
    write("أفق البصرة   •   العراق، البصرة", 752, 1063, 280, 14, brand, true);
    write("ufukalbasra.com", 42, 1063, 200, 14, brand, true, "left");
    write(
      "صفحة " + (index + 1) + " من " + pages.length,
      397,
      1063,
      160,
      13,
      ink,
      false,
      "center",
    );
    const url = canvas.toDataURL("image/jpeg", 0.93);
    if (win) {
      const image = win.document.createElement("img");
      image.src = url;
      win.document.body.append(image);
      printImages.push(image);
    } else {
      if (index) pdf.addPage();
      pdf.addImage(url, "JPEG", 0, 0, 210, 297);
    }
  }
  if (win) {
    await Promise.all(printImages.map((i) => i.decode()));
    win.focus();
    win.print();
  } else await pdf.save(sheet.filename + ".pdf", { returnPromise: true });
}
