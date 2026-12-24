import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Loader2, Upload, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";

import { PdfStockPreview } from "./PdfStockPreview";
import { quantity, type Report } from "@/features/stock/report";
import type { ProductStock } from "@/features/stock/compare";
import { readStock } from "@/features/stock/save";

type Row = (string | number | null)[];

/**
 * Fix Arabic text that arrived as mojibake (CP1256 bytes mis-decoded as Latin-1/UTF-8).
 * Detects strings that contain typical mojibake characters and re-decodes them as windows-1256.
 */
function fixArabicMojibake(s: string): string {
  if (!s) return s;
  // If it already contains Arabic characters, leave it alone.
  if (/[\u0600-\u06FF]/.test(s)) return s;
  // Mojibake heuristic: contains characters from the CP1256 high range (À-ÿ etc.)
  if (!/[\u00A0-\u00FF]/.test(s)) return s;
  try {
    const bytes = new Uint8Array(Array.from(s, ch => ch.charCodeAt(0) & 0xff));
    const decoded = new TextDecoder("windows-1256").decode(bytes);
    return /[\u0600-\u06FF]/.test(decoded) ? decoded : s;
  } catch {
    return s;
  }
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}

export function ImportProductsDialog({ open, onOpenChange, onDone }: Props) {
  const { lang } = useLanguage();
  const ar = lang === "ar";
  const [pdf,setPdf] = useState<{ report: Report; products: ProductStock[] }>();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [skipHeader, setSkipHeader] = useState(true);
  const [nameCol, setNameCol] = useState(2); // 1-indexed
  const [stockCol, setStockCol] = useState(3);
  const [costCol, setCostCol] = useState(4);
  const [zeroMissing, setZeroMissing] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);

  const reset = () => {
    setPdf(undefined); setFileName(""); setRows([]); setProgress(0);
    setNameCol(2); setStockCol(3); setCostCol(4); setSkipHeader(true); setZeroMissing(true);
  };

  const handleFile = async (file: File) => {
    if (!file) return;
    reset();
    setParsing(true);
    const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
    try {
      if (isPdf) {
        const { readPdf } = await import("@/features/stock/readPdf");
        const report = await readPdf(file);
        const products = await readStock();
        setFileName(file.name);
        setPdf({report, products});
        return;
      }
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      // codepage 1256 = Arabic (Windows). Helps when .xls files were saved with legacy encoding.
      const wb = XLSX.read(buf, { type: "array", codepage: 1256 });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json<Row>(ws, { header: 1, defval: null, raw: true });
      // Fix any cells that arrived as mojibake (CP1256 bytes interpreted as Latin-1)
      const fixed = (data as Row[]).map(row =>
        row?.map(cell => (typeof cell === "string" ? fixArabicMojibake(cell) : cell))
      );
      setFileName(file.name);
      setRows(fixed as Row[]);
    } catch (e) {
      toast.error(isPdf ? (ar ? "تعذّر التحقق من تقرير جرد المواد أو قائمة المنتجات. تأكد من اكتمال الصفحات والاتصال." :
        "Cannot verify the inventory PDF or catalog. Check the report and connection.") :
        e instanceof Error ? e.message : (ar ? "تعذّر قراءة الملف" : "Failed to read file"));
    } finally {
      setParsing(false);
    }
  };

  const dataRows = skipHeader ? rows.slice(1) : rows;
  const validRows = dataRows.filter(r => r && r[nameCol - 1] != null && String(r[nameCol - 1]).trim() !== "");
  const preview = validRows.slice(0, 5);

  const handleImport = async () => {
    if (!validRows.length) { toast.error(ar ? "لا توجد صفوف صالحة" : "No valid rows"); return; }
    setImporting(true); setProgress(0);

    // Build map: name_data -> stock (last value wins if duplicates)
    const incoming = new Map<string, { stock: number; cost_usd: number | null }>();
    for (const r of validRows) {
      const name = String(r[nameCol - 1] ?? "").trim();
      if (!name) continue;
      const stockRaw = r[stockCol - 1];
      let stockNum: number;
      try {
        stockNum = Math.floor(quantity(String(stockRaw ?? "").trim()));
        if (stockNum > 2147483647) throw Error("Overflow");
      } catch {
        toast.error(ar ? `تأكد من رصيد المادة ${name}` : `Invalid stock for ${name}`);
        setImporting(false);
        return;
      }
      const costRaw = costCol > 0 ? r[costCol - 1] : null;
      const costNum = Number(String(costRaw ?? "").replace(/[^\d.-]/g, ""));
      incoming.set(name, {
        stock: stockNum,
        cost_usd: costRaw != null && String(costRaw).trim() !== "" && Number.isFinite(costNum)
          ? Math.round(costNum * 100) / 100
          : null,
      });
    }

    let updated = 0, inserted = 0, fail = 0, zeroed = 0;

    try {
      // Send everything in parallel chunks to a single bulk RPC.
      // The RPC does the diff (update existing stock vs. insert new) in one SQL pass per chunk.
      const items = Array.from(incoming, ([name_data, v]) => ({ name_data, stock: v.stock, cost_usd: v.cost_usd }));
      const CHUNK = 1000;
      const CONCURRENCY = 4;
      const chunks: typeof items[] = [];
      for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));

      let doneChunks = 0;
      const runChunk = async (chunk: typeof items) => {
        const { data, error } = await supabase.rpc("bulk_upsert_products_by_name_data", {
          items: chunk,
        });
        if (error) { fail += chunk.length; }
        else {
          const row = Array.isArray(data) ? data[0] : data;
          updated += Number(row?.updated_count ?? 0);
          inserted += Number(row?.inserted_count ?? 0);
        }
        doneChunks++;
        setProgress(Math.round((doneChunks / Math.max(1, chunks.length)) * 100));
      };

      // Pool of workers
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, async () => {
          while (cursor < chunks.length) {
            const idx = cursor++;
            await runChunk(chunks[idx]);
          }
        })
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (ar ? "فشل الاستيراد" : "Import failed"));
      setImporting(false);
      return;
    }

    // The sheet is the full stock picture, so anything it omits is out of stock.
    // Only safe once every chunk landed: a failed chunk means some names never
    // reached the database, and zeroing on top of that would hide real stock.
    if (zeroMissing && fail === 0) {
      const { data, error } = await supabase.rpc("zero_stock_missing_from_import", {
        names: Array.from(incoming.keys()),
      });
      if (error) {
        toast.error(
          (ar ? "تعذّر تصفير المواد غير الموجودة في الملف: " : "Could not zero products missing from the sheet: ") +
            error.message
        );
      } else {
        zeroed = Number(data ?? 0);
      }
    } else if (zeroMissing && fail > 0) {
      toast.warning(
        ar
          ? "لم يتم تصفير المواد الغائبة لأن جزءاً من الاستيراد فشل"
          : "Skipped zeroing missing products because part of the import failed"
      );
    }

    setImporting(false);
    if (updated > 0) toast.success(ar ? `تم تحديث ${updated} منتج` : `Updated ${updated} products`);
    if (inserted > 0) toast.success(ar ? `تم إضافة ${inserted} منتج جديد` : `Added ${inserted} new products`);
    if (zeroed > 0) toast.success(ar ? `تم تصفير رصيد ${zeroed} منتج غير موجود في الملف` : `Zeroed stock for ${zeroed} products missing from the sheet`);
    if (fail > 0) toast.error(ar ? `فشل ${fail}` : `Failed: ${fail}`);
    onDone();
    onOpenChange(false);
    reset();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (importing || parsing) return; onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ar ? "استيراد الرصيد من PDF أو Excel" : "Import stock from PDF or Excel"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!pdf && <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-input bg-background p-6 text-sm text-muted-foreground hover:border-primary hover:text-primary">
            {parsing ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
            <span>{ar ? "اختر تقرير جرد المواد PDF أو ملف Excel" : "Choose an inventory PDF or Excel file"}</span>
            {fileName && (
              <span className="flex items-center gap-1 text-xs text-foreground">
                <FileSpreadsheet className="h-3.5 w-3.5" /> {fileName} — {rows.length} {ar ? "صف" : "rows"}
              </span>
            )}
            <input
              type="file"
              disabled={parsing || importing}
              accept=".pdf,application/pdf,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handleFile(f); }}
            />
          </label>}
          {pdf && <PdfStockPreview {...pdf} ar={ar} busy={importing} setBusy={setImporting}
            cancel={() => { reset(); onOpenChange(false); }}
            finish={() => { reset(); onDone(); onOpenChange(false); }} />}

          {rows.length > 0 && (
            <>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <Label htmlFor="skipHeader" className="cursor-pointer">
                  {ar ? "تجاهل الصف الأول (عناوين الأعمدة)" : "Skip first row (header)"}
                </Label>
                <Switch id="skipHeader" checked={skipHeader} onCheckedChange={setSkipHeader} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{ar ? "عمود اسم المادة" : "Name column"}</Label>
                  <Input type="number" min={1} max={rows[0]?.length || 10} value={nameCol}
                    onChange={(e) => setNameCol(Math.max(1, Number(e.target.value) || 1))} />
                </div>
                <div className="space-y-1.5">
                  <Label>{ar ? "عمود الرصيد" : "Stock column"}</Label>
                  <Input type="number" min={1} max={rows[0]?.length || 10} value={stockCol}
                    onChange={(e) => setStockCol(Math.max(1, Number(e.target.value) || 1))} />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <Label>{ar ? "عمود الكلفة بالدولار (0 = تجاهل)" : "Cost column in USD (0 = skip)"}</Label>
                  <Input type="number" min={0} max={rows[0]?.length || 10} value={costCol}
                    onChange={(e) => setCostCol(Math.max(0, Number(e.target.value) || 0))} />
                  <p className="text-xs text-muted-foreground">
                    {ar ? "الكلفة بالدينار = الكلفة بالدولار × 1500" : "Cost in IQD = USD cost × 1500"}
                  </p>
                </div>
              </div>

              <div className="rounded-md border border-border p-3">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="zeroMissing" className="cursor-pointer">
                    {ar ? "تصفير رصيد المواد غير الموجودة في الملف" : "Zero the stock of products missing from the sheet"}
                  </Label>
                  <Switch id="zeroMissing" checked={zeroMissing} onCheckedChange={setZeroMissing} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {ar
                    ? "يُعامَل الملف كصورة كاملة للمخزن: أي مادة في الموقع لا يذكرها الملف يصبح رصيدها صفر. المواد التي ليس لها عمود Data لا تتأثر."
                    : "The sheet is treated as the full warehouse picture: any product it does not list drops to zero. Products with no Data value are left alone."}
                </p>
              </div>

              <div className="rounded-md border border-border">
                <div className="border-b border-border bg-secondary/40 px-3 py-2 text-xs font-medium">
                  {ar ? `معاينة (${validRows.length} صف صالح)` : `Preview (${validRows.length} valid rows)`}
                </div>
                <div className="divide-y divide-border text-sm">
                  {preview.map((r, i) => (
                    <div key={i} className="flex justify-between gap-3 px-3 py-1.5">
                      <span className="truncate">{String(r[nameCol - 1] ?? "")}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {String(r[stockCol - 1] ?? "0")}
                        {costCol > 0 && (
                          <>
                            {" · "}${String(r[costCol - 1] ?? "0")}
                            {" · "}
                            {Math.round((Number(String(r[costCol - 1] ?? "0").replace(/[^\d.-]/g, "")) || 0) * 1500).toLocaleString("en-US")}
                            {ar ? " د.ع" : " IQD"}
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                  {!preview.length && (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      {ar ? "لا توجد بيانات للمعاينة" : "No data to preview"}
                    </div>
                  )}
                </div>
              </div>

              {importing && <Progress value={progress} />}
            </>
          )}
        </div>

        {!pdf && <DialogFooter>
          <Button variant="ghost" onClick={() => { reset(); onOpenChange(false); }} disabled={importing || parsing}>
            {ar ? "إلغاء" : "Cancel"}
          </Button>
          <Button onClick={handleImport} disabled={importing || !validRows.length} className="bg-gradient-brand">
            {importing && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {ar ? `استيراد ${validRows.length} منتج` : `Import ${validRows.length} products`}
          </Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
