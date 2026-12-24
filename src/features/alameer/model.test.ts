import { describe, it, expect } from "vitest";
import { inspect, type Snapshot } from "./model";
function sample(): Snapshot {
  const tables = {
    item: [
      { item_no: 1, item_name: "Panel", item_code: "42", item_bal: 2.75 },
      { item_no: 2, item_name: "Cable", item_code: "42", item_bal: 0 },
    ],
    person: [{ p_no: 2, p_name: "Test" }],
    mony: [],
    sale: [
      { shop_no: 2, menu_no: "100", menu_date: "2026-01-01", custom_no: 2 },
    ],
    sale_menu: [{ auto_seq: 1, seq: 2, item_no: 1, qty: 1 }],
    shop: [{ shop_no: 2, menu_no: "100", menu_date: "2026-01-01" }],
    shop_menu: [{ auto_seq: 1, seq: 2, item_no: 1, qty: 3.75 }],
  };
  return {
    tables,
    counts: Object.fromEntries(
      Object.entries(tables).map(([k, v]) => [k, v.length]),
    ),
  };
}
describe("Alameer archive", () => {
  it("keeps invoice namespaces and fractional stock separate even with repeated codes", () => {
    const v = inspect(sample());
    expect(v.duplicates).toBe(2);
    expect(v.differences).toBe(0);
    expect(v.stock[0].quantity).toBe(2.75);
    expect(v.invoices.sale.get(2)[0].qty).toBe(1);
    expect(v.invoices.shop.get(2)[0].qty).toBe(3.75);
  });
  it("flags stale counters and leaves negative quantities out of the storefront", () => {
    const s = sample();
    s.counts.item = 1;
    s.tables.item[0].item_bal = -1;
    const v = inspect(s);
    expect(v.warnings).toEqual(["item"]);
    expect(v.valid.map((l) => l.no)).toEqual([2]);
    expect(v.differences).toBe(1);
  });
  it("rejects incomplete snapshots and ambiguous IDs", () => {
    const s = sample();
    s.tables.sale_menu[0].seq = 77;
    expect(() => inspect(s)).toThrow();
    const t = sample();
    t.tables.item[0].item_no = 2;
    expect(() => inspect(t)).toThrow();
    const u = sample();
    delete u.tables.shop;
    expect(() => inspect(u)).toThrow();
  });
});
