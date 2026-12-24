import { describe, it, expect } from "vitest";
import { compare, type ProductStock } from "./compare";
import { parseReport, quantity, type Cell } from "./report";

function page() {
  const cell = (text: string, x: number, y = 738) => ({ text, x, y });
  return [
    cell("جرد ارصدة المواد ليوم", 320, 796),
    cell("23/12/2026", 220, 796),
    cell("اسم المادة", 333),
    cell("رمز المادة", 485),
    cell("الرصيد", 186),
    cell("قيمة الرصيد", 56),
    cell("معدل الكلفة", 125),
    cell("1", 536, 719),
    cell("42", 485, 719),
    cell("DC", 274, 719),
    cell("CABLE", 372, 719),
    cell("77.4", 186, 719),
    cell("100", 125, 719),
    cell("7740", 56, 719),
    cell("7,740", 56, 699),
    cell("1", 486, 48),
    cell("من", 493, 48),
    cell("1", 505, 48),
    cell("صفحة", 522, 48),
  ];
}
describe("inventory report", () => {
  it("reads by column and keeps the original decimals", () => {
    expect(parseReport([page().reverse()])).toEqual({
      date: "23/12/2026",
      lines: [{ no: 1, code: "42", name: "DC CABLE", quantity: 77.4 }],
    });
    expect(quantity("12,345.6")).toBe(12345.6);
    for (const bad of ["", "1,2", "-2", "2m", "1.3.0", "Infinity"]) expect(() => quantity(bad)).toThrow();
  });
  it("rejects changed layouts, page counts, gaps, unreadable fields and bad totals", () => {
    for (const [index, text] of [
      [4, "مبلغ"],
      [7, "2"],
      [11, "774"],
      [14, "7,741"],
      [15, "2"],
    ] as const) {
      const cells: Cell[] = page();
      cells[index].text = text;
      expect(() => parseReport([cells])).toThrow();
    }
    expect(() => parseReport([page().filter((c) => c.x !== 485)])).toThrow();
    expect(() => parseReport([])).toThrow();
  });
});

const product = (id: string, name_data: string, stock = 2): ProductStock => ({
  id,
  name_data,
  stock,
  is_active: true,
  name_ar: "",
  name_en: "",
  updated_at: "1",
});
const line = (no: number, name: string, quantity = 2) => ({ no, name, quantity, code: "527" });
describe("stock comparison", () => {
  it("preserves model punctuation and never matches by a repeated code", () => {
    const diff = compare(
      [line(1, "AP-362"), line(2, "ap362", 77.4), line(3, "  dc   cable ")],
      [product("a", "AP362", 77), product("b", "AP-362", 1), product("c", "DC CABLE")],
    );
    expect(diff.changed.map((m) => m.product.id)).toEqual(["b"]);
    expect(diff.matched).toHaveLength(3);
  });
  it("reserves duplicates, unknown names and inactive zero balances for review", () => {
    const diff = compare(
      [line(1, "A"), line(2, "a"), line(3, "B"), line(4, "C"), line(5, "D")],
      [
        product("a", "A"),
        product("b", "b"),
        product("c", "B"),
        { ...product("d", "D", 0), is_active: false },
        product("e", "E"),
        product("f", ""),
      ],
    );
    expect(diff.review.map((m) => m.reason)).toEqual([
      "duplicate",
      "duplicate",
      "duplicate",
      "new",
      "hidden",
    ]);
    expect(diff.changed).toHaveLength(0);
    expect(diff.available.map((p) => p.id)).toEqual(["e"]);
  });
});
