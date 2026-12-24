import header from "@/assets/ufuk-head.jpg";
import footer from "@/assets/ufuk-foot.jpg";
import watermark from "@/assets/ufuk-watermark.jpg";
import type { Sheet } from "./documents";
export async function output(sheet: Sheet, win: Window | null) {
  const [head, foot, mark] = [header, footer, watermark].map((src) => {
    const img = new Image();
    img.src = src;
    return img;
  });
  await Promise.all([
    head.decode(),
    foot.decode(),
    mark.decode(),
    document.fonts.ready,
  ]);
  const limit = sheet.form ? 552 : 655;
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
  ctx.font = "bold 14px Arial";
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
  // Use the space to the right of the numeric total, without squeezing Arabic glyphs.
  const writtenLines = sheet.form?.written ? wrap(sheet.form.written, 476) : [];
  const extraHeight = Math.max(0, writtenLines.length - 1) * 20;
  const reserved = sheet.form
    ? 155 + extraHeight
    : sheet.summary.length * 30 + 10;
  const pages: { cells: string[][]; height: number }[][] = [[]];
  let used = 0;
  sheet.rows.forEach((row, i) => {
    const cells = row.map((value, j) => wrap(value, sheet.widths[j] - 8));
    const height = Math.max(...cells.map((a) => a.length)) * 20 + 6;
    if (height > limit) throw Error("row too tall");
    if (
      used + height + (i === sheet.rows.length - 1 ? reserved : 0) > limit &&
      used
    ) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push({ cells, height });
    used += height;
  });
  if (used + reserved > limit) pages.push([]);
  const ink = "#090909",
    brand = "#99ccff";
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
    ctx.drawImage(mark, 24, 26, 745, 1070);
    ctx.drawImage(head, 26, 33, 742, 148);
    ctx.drawImage(foot, 27, 970, 740, 123);
    const f = sheet.form;
    const center = (s: string, x: number, y: number, w: number, size = 14) =>
      write(s, x, y, w, size, ink, true, "center");
    const box = (
      x: number,
      y: number,
      w: number,
      h: number,
      s: string,
      blue = false,
    ) => {
      if (blue) rect(x, y, w, h, brand);
      ctx.strokeRect(x, y, w, h);
      center(s, x + w / 2, y + h / 2, w - 7);
    };
    let y = 252;
    if (f) {
      const pair = (
        x: number,
        y: number,
        label: string,
        value: string,
        w = 130,
      ) => {
        write(label, x, y, 78, 15, ink, true);
        center(value, x - 82 - w / 2, y, w, 15);
      };
      pair(746, 202, "التاريخ", f.date + "  " + f.day, 150);
      pair(746, 230, "الوقت", f.time);
      pair(438, 202, "نوع الدفع", f.payment, 78);
      pair(438, 230, "العملة", f.unit, 78);
      pair(207, 202, "الرقم", f.number, 80);
      pair(207, 230, "اسم المنظم", f.user, 80);
      center("حضرة السيد", 590, 261, 105, 17);
      center(sheet.subtitle, 390, 261, 282, 17);
      center("المحترم", 205, 261, 75, 17);
      rect(245, 273, 290, 1, ink);
      pair(748, 294, "هاتف الزبون", f.phone, 234);
      pair(397, 294, "العنوان", f.address, 263);
      rect(422, 306, 233, 1, ink);
      rect(53, 306, 292, 1, ink);
      y = 314;
    } else {
      center(sheet.title, 397, 200, 680, 21);
      write(sheet.subtitle, 749, 231, 410, 16, ink, true);
      write(sheet.meta, 45, 231, 287, 15, ink, true, "left");
    }
    const row = (cells: string[][], height: number, header: boolean) => {
      if (header) rect(42, y, 710, height, brand);
      let x = 752;
      cells.forEach((cell, j) => {
        const w = sheet.widths[j];
        x -= w;
        ctx.strokeRect(x, y, w, height);
        cell.forEach((line, k) =>
          center(
            line,
            x + w / 2,
            y + height / 2 + (k - (cell.length - 1) / 2) * 20,
            w - 7,
          ),
        );
      });
      y += height;
    };
    row(
      sheet.headers.map((s) => [s]),
      28,
      true,
    );
    page.forEach((r) => row(r.cells, r.height, false));
    if (index === pages.length - 1) {
      y += 6;
      if (f) {
        f.boxes.forEach(([label, value], i) => {
          const x = i === 0 ? 42 : [542, 292, 42][(i - 1) % 3],
            top = i === 0 ? y : y + extraHeight + 30 * Math.ceil(i / 3);
          box(x, top, 98, 26, value);
          box(x + 98, top, 112, 26, label, true);
        });
        writtenLines.forEach((line, i) =>
          write(line, 744, y + 13 + i * 20, 476, 14, ink, true),
        );
        y += 120 + extraHeight;
        box(680, y, 72, 26, "الملاحظة");
        box(42, y, 638, 26, f.note);
        center("المجهز", 663, 925, 180);
        center("اسم السائق  " + f.driver, 397, 925, 245);
        center("رقم السيارة  " + f.car, 145, 925, 190);
      } else
        for (const [label, value] of sheet.summary) {
          box(42, y, 187, 29, value);
          box(229, y, 187, 29, label, true);
          y += 30;
        }
    }
    if (pages.length > 1)
      center("صفحة " + (index + 1) + " من " + pages.length, 397, 954, 170, 12);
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
