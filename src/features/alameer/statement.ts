import { amount, type Sheet } from "./documents";
import type { Row, Snapshot, inspect } from "./model";
type Coin = "IQD" | "USD";
type Entry = {
  kind: "sale" | "shop" | "mony";
  r: Row;
  day: string;
  label: string;
  ref: string;
  coin: Coin;
  debit: number;
  credit: number;
  balance: number;
};
const round = (x: number) => Math.round(x * 1e6) / 1e6;
const n = (x: unknown) => Number(x ?? 0);
export const balanceLabel = (x: number) =>
  x < 0 ? "له" : x > 0 ? "عليه" : "متوازن";
export const balanceText = (x: number) =>
  amount(Math.abs(x)) + " " + balanceLabel(x);
export function statement(
  data: Snapshot,
  v: ReturnType<typeof inspect>,
  id: number,
  from: string,
  to: string,
) {
  const person = v.people.get(id);
  const opening = { IQD: n(person.p_bal_id_f), USD: n(person.p_bal_dl_f) };
  const all: Entry[] = [];
  let invalid = !Number.isFinite(opening.IQD + opening.USD);
  function add(
    kind: Entry["kind"],
    r: Row,
    label: string,
    coin: Coin,
    debit: number,
    credit: number,
  ) {
    const day = String(kind === "mony" ? r.mony_date : r.menu_date).slice(
      0,
      10,
    );
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(debit + credit)) {
      invalid = true;
      return;
    }
    if (to && day > to) return;
    if (from && day < from) {
      opening[coin] = round(opening[coin] + debit - credit);
      return;
    }
    all.push({
      kind,
      r,
      day,
      label,
      coin,
      ref: String(r.menu_no ?? r.mony_no ?? "—"),
      debit: round(debit),
      credit: round(credit),
      balance: 0,
    });
  }
  // Alameer per_bal_1: cash invoices settle immediately. Deferred sales use wasl_*1.
  for (const kind of ["sale", "shop"] as const)
    for (const r of data.tables[kind]) {
      if (Number(r.custom_no) !== id) continue;
      if (
        ![1, 2].includes(Number(r.coin)) ||
        ![1, 2].includes(Number(r.pay_type))
      ) {
        invalid = true;
        continue;
      }
      const usd = n(r.coin) === 1,
        coin = usd ? "USD" : "IQD",
        cash = n(r.pay_type) === 1;
      const price = usd ? (kind === "shop" ? "cost" : "price_dl") : "price_id";
      const lines = v.invoices[kind].get(Number(r.shop_no));
      if (!lines?.length || lines.some((l) => l[price] == null)) {
        invalid = true;
        continue;
      }
      const net =
        lines.reduce((sum, l) => sum + Number(l.qty) * Number(l[price]), 0) -
        n(usd ? r.ksm_dl : r.ksm_id) +
        (kind === "sale" ? n(r.ojra) : 0);
      if (kind === "sale")
        add(
          kind,
          r,
          cash ? "بيع نقدي" : "بيع آجل",
          coin,
          net,
          cash ? net : n(usd ? r.wasl_dl1 : r.wasl_id1),
        );
      else
        add(
          kind,
          r,
          cash ? "شراء نقدي" : "شراء آجل",
          coin,
          cash ? net : 0,
          net,
        );
    }
  for (const r of data.tables.mony) {
    const type = n(r.hrka_type),
      direct =
        n(r.person_no) === id &&
        [0, 2, 4, 5].includes(n(r.srf_type)) &&
        [1, 2, 7].includes(type);
    const other = n(r.spender) === id && id > 0 && [1, 2].includes(type);
    if (!direct && !other) continue;
    const values = {
      IQD: n(r.aqual_id) + (n(r.aqual_dl) > 0 ? 0 : n(r.amount_id)),
      USD: n(r.aqual_dl) + (n(r.aqual_id) > 0 ? 0 : n(r.amount_dl)),
    };
    for (const coin of ["IQD", "USD"] as const) {
      const x = values[coin];
      if (x === 0) continue;
      if (direct)
        add(
          "mony",
          r,
          type === 1 ? "صرف" : type === 2 ? "قبض" : "سماح",
          coin,
          type === 1 ? x : 0,
          type === 1 ? 0 : x,
        );
      if (other)
        add("mony", r, "تحويل", coin, type === 1 ? 0 : x, type === 1 ? x : 0);
    }
  }
  all.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      n(a.r.shop_no ?? a.r.seq_no) - n(b.r.shop_no ?? b.r.seq_no),
  );
  const closing = { ...opening };
  for (const e of all) {
    closing[e.coin] = round(closing[e.coin] + e.debit - e.credit);
    e.balance = closing[e.coin];
  }
  const coins = (["IQD", "USD"] as const).filter(
    (c) => opening[c] !== 0 || all.some((e) => e.coin === c),
  );
  if (!coins.length) coins.push("IQD");
  const sheet: Sheet = {
    title: "كشف حساب زبون",
    subtitle: "حضرة السيد  " + person.p_name + "  •  " + id,
    meta: (from || "البداية") + "  —  " + (to || "آخر حركة"),
    filename:
      "UFUK-Statement-" + id + "-" + (from || "start") + "-" + (to || "end"),
    headers: ["التاريخ", "الحركة", "الرقم", "العملة", "عليه", "له", "الرصيد"],
    widths: [105, 94, 75, 67, 111, 111, 147],
    rows: [
      ...coins.map((c) => [
        "—",
        "رصيد سابق",
        "—",
        c,
        "—",
        "—",
        balanceText(opening[c]),
      ]),
      ...all.map((e) => [
        e.day,
        e.label,
        e.ref,
        e.coin,
        amount(e.debit),
        amount(e.credit),
        balanceText(e.balance),
      ]),
    ],
    summary: coins.map((c) => [
      "رصيد نهاية الفترة " + c,
      balanceText(closing[c]),
    ]),
  };
  return { all, opening, closing, coins, sheet, invalid };
}
