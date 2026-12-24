import type { Row, Snapshot, inspect } from "./model";
type View = ReturnType<typeof inspect>;
type Kind = "sale" | "shop";
export type Sheet = {
  title: string;
  subtitle: string;
  meta: string;
  filename: string;
  headers: string[];
  widths: number[];
  rows: string[][];
  summary: [string, string][];
};
export const amount = (v: unknown) =>
  v == null || v === "" || !Number.isFinite(Number(v))
    ? "—"
    : Number(v).toLocaleString("en-US", { maximumFractionDigits: 8 });
export const unitPrice = (r: Row, l: Row) =>
  r.coin === 1 ? l.price_dl : r.coin === 2 ? l.price_id : null;
export const currency = (r: Row) =>
  r.coin === 1 ? "USD" : r.coin === 2 ? "IQD" : "—";
export const contact = (r: Row, v: View) =>
  String(v.people.get(Number(r.custom_no))?.p_name ?? r.custom_no ?? "—");
export function invoice(kind: Kind, r: Row, v: View): Sheet {
  const lines = v.invoices[kind].get(Number(r.shop_no));
  if (!lines?.length) throw Error("Missing lines");
  const code = currency(r),
    dl = r.coin === 1;
  const value = (l: Row) =>
    amount(unitPrice(r, l)) === "—"
      ? null
      : Number(l.qty) * Number(unitPrice(r, l));
  const sum = lines.every((l) => value(l) != null)
    ? lines.reduce((s, l) => s + value(l), 0)
    : null;
  const discount = dl ? r.ksm_dl : r.ksm_id,
    received = dl ? r.wasl_dl : r.wasl_id;
  const summary: [string, string][] = [
    ["مجموع المواد", amount(sum)],
    ["الخصم", amount(discount)],
  ];
  if (sum != null && amount(discount) !== "—")
    summary.push(["بعد الخصم وقبل الرسوم", amount(sum - Number(discount))]);
  if (received != null)
    summary.push([kind === "sale" ? "الواصل" : "المدفوع", amount(received)]);
  return {
    title:
      (kind === "sale" ? "فاتورة بيع" : "فاتورة شراء") + "  •  " + r.menu_no,
    subtitle: (kind === "sale" ? "الزبون" : "المجهّز") + "  " + contact(r, v),
    meta: String(r.menu_date).slice(0, 10) + "   |   " + code,
    filename:
      "UFUK-" + kind + "-" + String(r.menu_no).replace(/[^a-zA-Z0-9_-]/g, "_"),
    headers: ["ت", "المادة", "الكمية", "سعر الوحدة", "قيمة السطر"],
    widths: [40, 293, 87, 138, 152],
    rows: lines.map((l, i) => [
      String(i + 1),
      String(v.items.get(Number(l.item_no))?.item_name ?? l.item_no),
      amount(l.qty),
      amount(unitPrice(r, l)),
      amount(value(l)),
    ]),
    summary: summary.map(([k, x]) => [k, x === "—" ? x : x + " " + code]),
  };
}
export function movements(data: Snapshot, v: View, id: number, kind: Kind) {
  return data.tables[kind]
    .flatMap((r) =>
      v.invoices[kind]
        .get(Number(r.shop_no))
        .filter((l) => Number(l.item_no) === id)
        .map((l) => ({
          r,
          l,
          cells: [
            String(r.menu_no),
            String(r.menu_date).slice(0, 10),
            contact(r, v),
            amount(l.qty),
            amount(unitPrice(r, l)) + " " + currency(r),
          ],
        })),
    )
    .sort(
      (a, b) =>
        b.cells[1].localeCompare(a.cells[1]) ||
        Number(b.r.shop_no) - Number(a.r.shop_no),
    );
}
export function movementSheet(
  name: string,
  kind: Kind,
  rows: ReturnType<typeof movements>,
  id: number,
): Sheet {
  return {
    title: kind === "sale" ? "حركة مادة • المبيعات" : "حركة مادة • المشتريات",
    subtitle: name,
    meta:
      "#" +
      id +
      "   |   " +
      rows.length +
      " " +
      (rows.length === 1 ? "سطر" : "سطور"),
    filename: "UFUK-movement-" + kind + "-" + id,
    headers: [
      "الفاتورة",
      "التاريخ",
      kind === "sale" ? "الزبون" : "المجهّز",
      "الكمية",
      "سعر الوحدة",
    ],
    widths: [94, 115, 244, 85, 172],
    rows: rows.map((m) => m.cells),
    summary: [
      ["مجموع الكميات", amount(rows.reduce((s, m) => s + Number(m.l.qty), 0))],
    ],
  };
}
