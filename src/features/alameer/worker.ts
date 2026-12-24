import MDBReader from "mdb-reader/browser";
import { Buffer } from "buffer";
import {
  ensure,
  fields,
  keys,
  required,
  inspect,
  type Snapshot,
  type Row,
} from "./model";

// Only business tables are eligible. No MSys catalog, users, passwords, device paths or payment card data.
self.onmessage = ({ data }: { data: ArrayBuffer }) => {
  try {
    const bytes = Buffer.from(data);
    ensure(bytes.subarray(4, 19).toString("ascii") === "Standard Jet DB");
    const db = new MDBReader(bytes),
      names = new Set(db.getTableNames());
    const snapshot: Snapshot = { tables: {}, counts: {} };
    for (const key of keys) {
      if (!names.has(key)) {
        ensure(!required.includes(key));
        continue;
      }
      const t = db.getTable(key);
      const columns = t
        .getColumnNames()
        .filter(
          (c) =>
            /^[a-z][a-z0-9_]*$/i.test(c) &&
            !/(pass|pwd|pin|token|secret|card_no|item_pic|constructor|prototype)/i.test(
              c,
            ),
        );
      ensure(
        (fields[key] || "")
          .split(" ")
          .filter(Boolean)
          .every((c) => columns.includes(c)),
      );
      snapshot.counts[key] = t.rowCount;
      snapshot.tables[key] = t.getData({ columns }).map((raw) => {
        const row: Row = {};
        for (const c of columns) {
          const v = raw[c];
          if (v == null) continue;
          if (v instanceof Date) row[c] = v.toISOString();
          else if (typeof v === "string") row[c] = v.split("\0").join("");
          else if (typeof v === "boolean" || typeof v === "number") {
            ensure(typeof v !== "number" || Number.isFinite(v));
            row[c] = v;
          } else if (typeof v === "bigint") row[c] = String(v);
          else throw Error("Unsupported column");
        }
        return row;
      });
    }
    inspect(snapshot);
    self.postMessage(snapshot);
  } catch {
    self.postMessage(null);
  }
};
