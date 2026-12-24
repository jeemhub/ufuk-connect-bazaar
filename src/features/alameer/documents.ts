import { words } from "./words";
import type { Row, Snapshot, inspect } from "./model";
type View = ReturnType<typeof inspect>;
type Kind = "sale" | "shop";
export type Sheet = {
  title: string;
  form?: {
    number: string;
    date: string;
    day: string;
    time: string;
    payment: string;
    unit: string;
    user: string;
    phone: string;
    address: string;
    note: string;
    driver: string;
    car: string;
    written: string;
    boxes: string[][];
  };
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
  const discount = Number((dl ? r.ksm_dl : r.ksm_id) ?? 0),
    fee = Number(r.ojra ?? 0);
  const net = sum == null ? null : sum - discount + fee;
  const unit = dl ? "دولار" : r.coin === 2 ? "دينار" : "—";
  const prev = dl ? r.old_bal_dl : r.old_bal_id;
  const total = prev == null || net == null ? null : Number(prev) + net;
  const paid = (usd: boolean) => {
    if (kind === "shop") return r.pay_type === 1 && usd === dl ? net : null;
    if (r.pay_type === 2 && usd === dl)
      return (usd ? r.wasl_dl1 : r.wasl_id1) ?? 0;
    return usd ? r.wasl_dl : r.wasl_id;
  };
  const balance = (usd: boolean) => {
    const old = usd ? r.old_bal_dl : r.old_bal_id;
    if (old == null || net == null) return "—";
    if (usd !== dl) return amount(old);
    if (r.pay_type === 1) return amount(old);
    if (kind === "shop") return amount(Number(old) - net);
    const settled = usd ? r.wasl_dl1 : r.wasl_id1;
    return amount(Number(old) + net - Number(settled ?? 0));
  };
  const person = v.people.get(Number(r.custom_no));
  const time = String(r.tt ?? "").match(/(\d{2}):(\d{2})/);
  const title = kind === "sale" ? "فاتورة بيع" : "فاتورة شراء";
  return {
    title,
    subtitle: contact(r, v),
    meta: code,
    form: {
      number: String(r.menu_no),
      date: String(r.menu_date).slice(0, 10).replace(/-/g, "/"),
      day: String(r.dd ?? ""),
      time: time
        ? (Number(time[1]) % 12 || 12) +
          ":" +
          time[2] +
          (Number(time[1]) >= 12 ? " PM" : " AM")
        : "",
      payment: r.pay_type === 1 ? "نقدي" : r.pay_type === 2 ? "آجل" : "—",
      unit,
      user: String(r.uu ?? ""),
      phone: String(person?.p_tel ?? ""),
      address: String(person?.p_addrs ?? ""),
      note: String(r.note ?? ""),
      driver: String(r.driver ?? ""),
      car: String(r.car_no ?? ""),
      written: sum == null ? "" : words(sum, unit),
      boxes: [
        ["مجموع القائمة", amount(sum)],
        ["الخصم", amount(discount)],
        ["أجور تحميل", amount(fee)],
        ["الحساب السابق", amount(prev)],
        [
          kind === "sale" ? "الواصل دولار" : "المدفوع دولار",
          amount(paid(true)),
        ],
        [
          kind === "sale" ? "الواصل دينار" : "المدفوع دينار",
          amount(paid(false)),
        ],
        ["المجموع الكلي", amount(total)],
        ["عدد المواد", amount(lines.reduce((a, l) => a + Number(l.qty), 0))],
        ["الحساب المتبقي $", balance(true)],
        ["الحساب المتبقي دينار", balance(false)],
      ],
    },
    filename:
      "UFUK-" + kind + "-" + String(r.menu_no).replace(/[^a-zA-Z0-9_-]/g, "_"),
    headers: ["ت", "التفاصيل", "الكمية", "السعر", "المبلغ", "ملاحظة"],
    widths: [34, 305, 62, 83, 103, 123],
    rows: lines.map((l, i) => [
      String(i + 1),
      String(v.items.get(Number(l.item_no))?.item_name ?? l.item_no),
      amount(l.qty),
      amount(unitPrice(r, l)),
      amount(value(l)),
      String(l.note1 ?? ""),
    ]),
    summary: [],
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
