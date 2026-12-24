export const labels = {
  item: "المواد",
  group: "مجاميع المواد",
  type: "الأنواع",
  bar_code: "الباركود",
  fraa: "الفروع",
  sale: "فواتير البيع",
  sale_menu: "تفاصيل البيع",
  shop: "فواتير الشراء",
  shop_menu: "تفاصيل الشراء",
  person: "الأشخاص والأرصدة",
  mony: "حركات الصندوق",
  blance_mony: "أرصدة الصندوق",
  blance_bank: "المصارف",
  sale_his: "سجل البيع",
  sale_menu_his: "سجل تفاصيل البيع",
  shop_his: "سجل الشراء",
  shop_menu_his: "سجل تفاصيل الشراء",
  mony_his: "سجل الصندوق",
  sale_wait: "مبيعات معلقة",
  sale1: "مبيعات إضافية",
  sale_menu1: "تفاصيل إضافية",
  sale_menu_1: "تخصيص الكميات",
  saler: "البائعون",
  notesf: "الملاحظات",
  equal: "التسويات",
  equal_pr: "تفاصيل التسويات",
  jha_srf: "جهات الصرف",
  jha_kbd: "جهات القبض",
  jha_imp: "جهات إضافية",
  jha_shb: "جهات السحب",
};
export type Key = keyof typeof labels;
export type Row = Record<string, string | number | boolean | null>;
export type Snapshot = {
  tables: Partial<Record<Key, Row[]>>;
  counts: Partial<Record<Key, number>>;
};
export const keys = Object.keys(labels) as Key[];
export const required: Key[] = [
  "item",
  "sale",
  "sale_menu",
  "shop",
  "shop_menu",
  "mony",
  "person",
];
export const fields: Partial<Record<Key, string>> = {
  item: "item_no item_code item_name item_bal",
  person: "p_no p_name p_bal_id p_bal_dl",
  mony: "seq_no mony_no mony_date amount_id amount_dl",
  sale: "shop_no menu_no menu_date custom_no coin",
  shop: "shop_no menu_no menu_date custom_no coin",
  sale_menu: "auto_seq seq item_no qty price_id price_dl",
  shop_menu: "auto_seq seq item_no qty price_id price_dl",
};
export function ensure(v: unknown): asserts v {
  if (!v) throw Error("Invalid Alameer data");
}
function index(rows: Row[], field: string) {
  const byId = new Map<number, Row>();
  for (const r of rows) {
    const id = r[field];
    ensure(typeof id === "number" && Number.isSafeInteger(id) && !byId.has(id));
    byId.set(id, r);
  }
  return byId;
}
export function inspect({ tables: t, counts }: Snapshot) {
  for (const k of required) ensure(Array.isArray(t[k]));
  const items = index(t.item, "item_no"),
    people = index(t.person, "p_no");
  ensure(items.size);
  const warnings = keys.filter((k) => t[k] && t[k].length !== counts[k]);
  const flow = new Map<number, number>(),
    codes = new Map<string, number>();
  const invoices: Record<"sale" | "shop", Map<number, Row[]>> = {
    sale: new Map(),
    shop: new Map(),
  };
  for (const kind of ["sale", "shop"] as const) {
    const docs = index(t[kind], "shop_no"),
      lines = invoices[kind];
    for (const [id, h] of docs) {
      ensure(
        String(h.menu_no ?? "").trim() &&
          typeof h.menu_date === "string" &&
          /^\d{4}-\d{2}-\d{2}/.test(h.menu_date),
      );
      lines.set(id, []);
    }
    for (const r of index(
      t[kind === "sale" ? "sale_menu" : "shop_menu"],
      "auto_seq",
    ).values()) {
      const id = Number(r.item_no),
        list = lines.get(Number(r.seq));
      ensure(
        r.item_no != null &&
          r.seq != null &&
          list &&
          items.has(id) &&
          typeof r.qty === "number" &&
          Number.isFinite(r.qty),
      );
      list.push(r);
      flow.set(id, (flow.get(id) || 0) + (kind === "sale" ? -r.qty : r.qty));
    }
    for (const list of lines.values()) ensure(list.length);
  }
  const stock = [...items].map(([no, r]) => {
    const code = String(r.item_code ?? "").trim(),
      name = String(r.item_name ?? "").trim(),
      quantity = r.item_bal;
    ensure(name && typeof quantity === "number" && Number.isFinite(quantity));
    if (code) codes.set(code, (codes.get(code) || 0) + 1);
    return { no, code, name, quantity };
  });
  const duplicates = stock.filter((r) => codes.get(r.code) > 1).length;
  const differences = stock.filter(
    (r) => Math.abs((flow.get(r.no) || 0) - r.quantity) > 1e-6,
  ).length;
  const valid = stock.filter(
    (i) => i.quantity >= 0 && i.quantity <= 2147483647,
  );
  return {
    items,
    people,
    invoices,
    stock,
    valid,
    duplicates,
    differences,
    warnings,
  };
}
