import { supabase } from "@/integrations/supabase/client";
import type { Match, ProductStock } from "./compare";

export async function readStock() {
  const products: ProductStock[] = [];
  for (let start = 0; ; start += 500) {
    const { data, count, error } = await supabase
      .from("products")
      .select("id,name_data,name_ar,name_en,stock,is_active,updated_at", { count: "exact" })
      .order("id")
      .range(start, start + 499);
    if (error || !data?.length) throw Error("Catalog unavailable");
    products.push(...data);
    if (products.length === count && new Set(products.map((p) => p.id)).size === count) return products;
    if (data.length < 500 || products.length >= count) throw Error("Incomplete catalog");
  }
}

// Use the current user's normal table permissions. A stale preview cannot
// overwrite an edit. A failed match stops the queue before the zeroing phase.
export async function saveStock(changes: Match[], zeros: ProductStock[], progress: (n: number) => void) {
  const ids = [...changes.map((m) => m.product.id), ...zeros.map((p) => p.id)];
  if (new Set(ids).size !== ids.length) throw Error("Repeated product");
  let done = 0,
    failed = false;
  async function run(rows: { product: ProductStock; stock: number; name_data?: string }[]) {
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(rows.length, 6) }, async () => {
        while (!failed && cursor < rows.length) {
          const { product, ...patch } = rows[cursor++];
          try {
            const { data, error } = await supabase
              .from("products")
              .update(patch)
              .eq("id", product.id)
              .eq("stock", product.stock)
              .eq("updated_at", product.updated_at)
              .eq("name_data", product.name_data!)
              .select("id,stock,name_data")
              .single();
            if (
              error ||
              data?.id !== product.id ||
              data.stock !== patch.stock ||
              data.name_data !== (patch.name_data ?? product.name_data)
            )
              failed = true;
            else progress(++done);
          } catch {
            failed = true;
          }
        }
      }),
    );
    if (failed) throw Error("Update conflict");
  }
  await run(
    changes.map(({ product, line }) => ({
      product,
      stock: Math.floor(line.quantity),
      ...(product.name_data !== line.name ? { name_data: line.name } : {}),
    })),
  );
  await run(zeros.map((product) => ({ product, stock: 0 })));
  return done;
}
