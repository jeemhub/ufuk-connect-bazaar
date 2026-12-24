import { cleanName, type StockLine } from "./report";

export type ProductStock = {
  id: string;
  updated_at: string;
  name_data: string | null;
  name_ar: string;
  name_en: string;
  stock: number;
  is_active: boolean;
};
export type Match = { line: StockLine; product: ProductStock };
export type Review = { line: StockLine; reason: "duplicate" | "new" | "hidden"; candidate?: ProductStock };

function key(s: string) {
  // Keep punctuation, decimals and word boundaries (AP-362 and AP362 are distinct rows).
  return cleanName(s).toUpperCase();
}

function index<T>(items: T[], name: (item: T) => string) {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const k = key(name(item));
    if (!result.has(k)) result.set(k, []);
    result.get(k)!.push(item);
  }
  return result;
}

export function compare(lines: StockLine[], products: ProductStock[]) {
  const incoming = index(lines, (l) => l.name);
  const catalog = index(products, (p) => p.name_data ?? "");
  const matched: Match[] = [],
    review: Review[] = [];
  for (const line of lines) {
    const k = key(line.name);
    const found = catalog.get(k) ?? [];
    if (incoming.get(k)!.length !== 1 || found.length > 1) review.push({ line, reason: "duplicate" });
    else if (!found.length) review.push({ line, reason: "new" });
    else if (!found[0].is_active && !found[0].stock && line.quantity > 0)
      review.push({ line, reason: "hidden", candidate: found[0] });
    else matched.push({ line, product: found[0] });
  }
  const available = products.filter((p) => {
    const k = key(p.name_data ?? "");
    return k && !incoming.has(k) && catalog.get(k)!.length === 1;
  });
  const changed = matched.filter((m) => Math.floor(m.line.quantity) !== m.product.stock);
  return { matched, changed, review, available };
}
