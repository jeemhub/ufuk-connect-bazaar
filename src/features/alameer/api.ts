import { cleanName } from "@/features/stock/report";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { Match } from "@/features/stock/compare";
import { ensure, type Key, type Snapshot } from "./model";

export type Entry = {
  id: number;
  created_at: string;
  actor: string;
  counts: Partial<Record<Key, number>>;
};
async function rpc<T>(op: string, arg: Json = null) {
  const { data, error } = await supabase.rpc("alameer_archive", { op, arg });
  ensure(!error && data !== null);
  return data as T;
}
export const listArchives = (before?: number) =>
  rpc<Entry[]>("list", before ? { before } : null);
export const loadArchive = (id: number) => rpc<Snapshot>("read", { id });
export const archive = (data: Snapshot) =>
  rpc<{ existing: boolean; id: number }>("archive", data);
export function saveAmr(changes: Match[]) {
  return rpc<number>(
    "stock",
    changes.map(({ line, product: p }) => ({
      id: p.id,
      qty: Math.floor(line.quantity),
      name:
        cleanName(line.name).toUpperCase() ===
        cleanName(p.name_data || "").toUpperCase()
          ? p.name_data
          : line.name,
      prev: p.stock,
      stamp: p.updated_at,
      old_name: p.name_data,
      source_no: line.no,
    })),
  );
}
