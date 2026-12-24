import { it, expect } from "vitest";
import { statement } from "./statement";
import { inspect } from "./model";
import { invoice } from "./documents";
const sale = {
  shop_no: 1,
  menu_no: 1,
  menu_date: "2026-12-01",
  pay_type: 2,
  custom_no: 1,
  coin: 2,
  wasl_id1: 20,
  ksm_id: 5,
  ojra: 2,
  old_bal_id: 30,
};
const line = { seq: 1, item_no: 1, qty: 2, price_id: 100, auto_seq: 1 };
const data = {
  counts: {},
  tables: {
    item: [{ item_no: 1, item_name: "Test", item_bal: 0 }],
    person: [{ p_no: 1, p_name: "Test", p_bal_id_f: 30 }],
    sale: [sale, { ...sale, menu_date: "2026-12-02", shop_no: 2, pay_type: 1 }],
    sale_menu: [line, { ...line, seq: 2, auto_seq: 2 }],
    shop: [],
    shop_menu: [],
    mony: [
      { mony_date: "2026-12-02", person_no: 1, hrka_type: 2, amount_id: 40 },
      { mony_date: "2026-12-03", person_no: 1, hrka_type: 1, amount_dl: 11 },
      { mony_date: "2026-12-04", person_no: 1, hrka_type: 2, amount_id: 60 },
    ],
  },
};
const v = inspect(data);
it("brings forward prior invoices, offsets cash and isolates currencies and end date", () => {
  const report = statement(data, v, 1, "2026-12-02", "2026-12-03");
  expect(report.invalid).toBe(false);
  expect(report.opening.IQD).toBe(207);
  expect(report.all).toHaveLength(3);
  expect(report.closing).toEqual({ IQD: 167, USD: 11 });
  expect(statement(data, v, 1, "", "").closing.IQD).toBe(107);
});
it("shows deferred payments and net remaining on the invoice", () => {
  const form = invoice("sale", sale, v).form;
  expect(form.boxes[5][1]).toBe("20");
  expect(form.boxes[9][1]).toBe("207");
  expect(form.written).toBe("مائتان دينار فقط");
});
it("refuses unsupported payment types", () => {
  expect(
    statement(
      { ...data, tables: { ...data.tables, sale: [{ ...sale, pay_type: 9 }] } },
      v,
      1,
      "",
      "",
    ).invalid,
  ).toBe(true);
});
