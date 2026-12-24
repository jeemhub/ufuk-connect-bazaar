// Text layer of the A4 "جرد ارصدة المواد" report. Cell centres are PDF points
// measured from the bottom left. Codes are for display only: they can repeat.
export type Cell = { text: string; x: number; y: number };
export type StockLine = { no: number; code: string; name: string; quantity: number };
export type Report = { date: string; lines: StockLine[] };

export function cleanName(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

export function quantity(s: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) throw Error("Invalid number");
  const value = Number(s.replace(/,/g, ""));
  if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER) throw Error("Out of range");
  return value;
}

export function parseReport(pages: Cell[][]): Report {
  const lines: StockLine[] = [];
  let sum = 0;
  const date = pages[0]?.find((c) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c.text))?.text;
  if (!date || !pages[0].some((c) => c.text.includes("جرد ارصدة المواد"))) throw Error("Unknown report");

  pages.forEach((page, index) => {
    const near = (x: number, y: number, delta = 4) =>
      page.filter((c) => Math.abs(c.x - x) < delta && Math.abs(c.y - y) < 2);
    const header = page.find((c) => c.text === "الرصيد" && Math.abs(c.x - 186) < 4);
    if (
      !header ||
      near(333, header.y)[0]?.text !== "اسم المادة" ||
      near(485, header.y)[0]?.text !== "رمز المادة" ||
      near(125, header.y)[0]?.text !== "معدل الكلفة" ||
      near(56, header.y)[0]?.text !== "قيمة الرصيد"
    )
      throw Error("Unexpected columns");
    const footer = page.filter((c) => c.y < 60 && c.x > 450).sort((a, b) => a.x - b.x);
    if (footer.map((c) => c.text).join(" ") !== [pages.length, "من", index + 1, "صفحة"].join(" "))
      throw Error("Missing page");

    const numbers = page
      .filter((c) => c.y > 60 && c.y < header.y - 5 && Math.abs(c.x - 536) < 4)
      .sort((a, b) => b.y - a.y);
    if (!numbers.length) throw Error("Empty page");
    for (const { text, y } of numbers) {
      const field = (x: number) => {
        const found = near(x, y);
        if (found.length !== 1) throw Error("Incomplete row");
        return found[0].text;
      };
      const code = field(485);
      const name = cleanName(
        page
          .filter((c) => c.x > 196 && c.x < 477 && Math.abs(c.y - y) < 2)
          .sort((a, b) => a.x - b.x)
          .map((c) => c.text)
          .join(" "),
      ).replace(/^B \.S /, "B.S ");
      const stock = quantity(field(186));
      const rate = quantity(field(125));
      const value = quantity(field(56));
      if (
        text !== String(lines.length + 1) ||
        !name ||
        !/^\d+$/.test(code) ||
        stock > 2147483647 ||
        Math.abs(stock * rate - value) > 0.01
      )
        throw Error("Invalid inventory row");
      lines.push({ no: Number(text), code, name, quantity: stock });
      sum += value;
    }
    if (index === pages.length - 1) {
      const totals = page.filter((c) => Math.abs(c.x - 56) < 4 && c.y > 54 && c.y < numbers.at(-1)!.y - 5);
      if (totals.length !== 1 || Math.abs(quantity(totals[0].text) - sum) > 0.501)
        throw Error("Incomplete total");
    }
  });
  return { date, lines };
}
