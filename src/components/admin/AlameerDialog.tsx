import { useState, useEffect, useMemo, useRef } from "react";
import {
  Archive,
  Database,
  Package,
  Upload,
  Loader2,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  inspect,
  keys,
  labels,
  type Key,
  type Snapshot,
  type Row,
} from "@/features/alameer/model";
import {
  archive,
  loadArchive,
  listArchives,
  saveAmr,
  type Entry,
} from "@/features/alameer/api";
import { readAmr } from "@/features/alameer/read";
import { readStock } from "@/features/stock/save";
import type { ProductStock } from "@/features/stock/compare";
import { PdfStockPreview } from "./PdfStockPreview";

const fmt = (x: unknown) =>
  x == null
    ? "—"
    : typeof x === "number"
      ? x.toLocaleString("en-US", { maximumFractionDigits: 8 })
      : typeof x === "boolean"
        ? x
          ? "نعم"
          : "لا"
        : String(x).replace(/T00:00:00\.000Z$/, "");
const stamp = (d: string) =>
  new Date(d).toLocaleString("ar-IQ-u-nu-latn", {
    timeZone: "Asia/Baghdad",
    dateStyle: "medium",
    timeStyle: "short",
  });
const basics: Key[] = ["item", "sale", "shop", "person", "mony"];
const indexed: Partial<Record<Key, string[]>> = {
  item: ["item_name", "item_code", "item_bal", "item_no"],
  person: ["p_name", "p_no", "p_bal_id", "p_bal_dl", "p_tel"],
  sale: ["menu_no", "menu_date", "custom_no", "coin"],
  shop: ["menu_no", "menu_date", "custom_no", "coin"],
  mony: ["mony_no", "mony_date", "person_no", "amount_id", "amount_dl"],
};
const titles: Record<string, string> = {
  item_name: "المادة",
  item_code: "الرمز",
  item_bal: "الرصيد",
  item_no: "رقم المادة",
  p_name: "الاسم",
  p_no: "الرقم",
  p_bal_id: "رصيد بالدينار",
  p_bal_dl: "رصيد بالدولار",
  p_tel: "الهاتف",
  menu_no: "رقم الفاتورة",
  menu_date: "التاريخ",
  custom_no: "الطرف",
  coin: "العملة",
  mony_no: "رقم السند",
  mony_date: "التاريخ",
  person_no: "الطرف",
  amount_id: "الدينار",
  amount_dl: "الدولار",
  qty: "الكمية",
  price_dl: "السعر بالدولار",
  price_id: "السعر بالدينار",
  note: "ملاحظة",
  p_addrs: "العنوان",
  shop_no: "الرقم الداخلي",
  ksm_dl: "الخصم بالدولار",
  ksm_id: "الخصم بالدينار",
  seq: "المرجع",
  dolar: "سعر الصرف",
};
function Browser({
  snapshot,
  view,
}: {
  snapshot: Snapshot;
  view: ReturnType<typeof inspect>;
}) {
  const [kind, setKind] = useState<Key>("item"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0);
  const [detail, setDetail] = useState<Row>();
  const rows = snapshot.tables[kind] || [],
    cols = indexed[kind] || Object.keys(rows[0] || {}).slice(0, 5);
  const display = (key: string, r: Row) => {
    const val = r[key];
    if (key === "person_no" || key === "custom_no")
      return String(view.people.get(Number(val))?.p_name || fmt(val));
    if (key === "coin") return val === 1 ? "USD" : val === 2 ? "IQD" : fmt(val);
    return fmt(val);
  };
  const filtered = rows.filter(
    (r) =>
      !query.trim() ||
      [
        ...Object.values(r),
        display("custom_no", r),
        display("person_no", r),
      ].some((v) =>
        String(v ?? "")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
  );
  function choose(k: Key) {
    setKind(k);
    setQuery("");
    setPage(0);
    setDetail(undefined);
  }
  const lines =
    detail && (kind === "sale" || kind === "shop")
      ? view.invoices[kind].get(Number(detail.shop_no))
      : null;
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {basics.map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            onClick={() => choose(k)}
            className={
              "rounded-xl border p-2 text-start text-xs " +
              (kind === k
                ? "border-primary bg-primary/10 text-primary"
                : "bg-background hover:bg-muted")
            }
          >
            {labels[k]}
            <strong className="block text-xl tabular-nums">
              {snapshot.tables[k]?.length}
            </strong>
          </button>
        ))}
      </div>
      {detail ? (
        <div className="space-y-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDetail(undefined)}
          >
            <ArrowRight className="h-4 w-4" />
            {labels[kind]}
          </Button>
          {lines && (
            <div className="rounded-lg bg-muted/50 p-3">
              <strong>
                فاتورة {kind === "sale" ? "بيع" : "شراء"} رقم{" "}
                <bdi>{fmt(detail.menu_no)}</bdi> ·{" "}
                {display("custom_no", detail)}
              </strong>
              <p className="text-xs">
                {display("menu_date", detail)} · {lines.length} سطر · الأسعار
                حسب حقول الأمير قبل احتساب الخصومات
              </p>
              <div className="max-h-60 overflow-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      {[
                        "المادة",
                        "الكمية",
                        "السعر بالدينار",
                        "السعر بالدولار",
                      ].map((s) => (
                        <th key={s} className="p-2 text-start">
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={String(l.auto_seq)} className="border-t">
                        <td className="p-2">
                          <bdi>
                            {fmt(view.items.get(Number(l.item_no))?.item_name)}
                          </bdi>
                        </td>
                        {["qty", "price_id", "price_dl"].map((k) => (
                          <td className="p-2" key={k}>
                            <bdi>{fmt(l[k])}</bdi>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            {Object.entries(detail).map(([k, v]) => (
              <div className="min-w-0 rounded border p-2" key={k}>
                <dt className="text-xs text-muted-foreground">
                  {titles[k] || k}
                </dt>
                <dd className="break-words">
                  <bdi>{fmt(v)}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="جدول البيانات"
              className="h-10 max-w-full rounded-md border bg-background px-2 text-sm"
              value={kind}
              onChange={(e) => choose(e.target.value as Key)}
            >
              {keys
                .filter((k) => snapshot.tables[k])
                .map((k) => (
                  <option key={k} value={k}>
                    {labels[k]} ({snapshot.tables[k].length})
                  </option>
                ))}
            </select>
            <Input
              className="min-w-40 flex-1"
              placeholder="بحث بالاسم أو الرقم أو التاريخ"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <div
            className="max-h-[32vh] overflow-auto rounded-lg border"
            key={kind + page + query}
          >
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="sticky top-0 bg-secondary">
                <tr>
                  {cols.map((k) => (
                    <th className="p-2 text-start" key={k}>
                      {titles[k] || k}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.slice(page * 25, page * 25 + 25).map((r, i) => (
                  <tr key={i} className="border-t hover:bg-muted/50">
                    {cols.map((k) => (
                      <td className="max-w-64 truncate p-2" key={k}>
                        <bdi>{display(k, r)}</bdi>
                      </td>
                    ))}
                    <td>
                      <Button
                        size="sm"
                        variant="link"
                        onClick={() => setDetail(r)}
                      >
                        التفاصيل
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p className="p-3 text-sm">لا توجد سجلات</p>}
          </div>
          <div className="flex items-center justify-between text-xs">
            <Button
              size="sm"
              variant="outline"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              السابق
            </Button>
            {filtered.length} سجل · صفحة {page + 1} من{" "}
            {Math.max(1, Math.ceil(filtered.length / 25))}
            <Button
              size="sm"
              variant="outline"
              disabled={(page + 1) * 25 >= filtered.length}
              onClick={() => setPage(page + 1)}
            >
              التالي
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
export default function AlameerDialog({
  close,
  onStock,
}: {
  close: () => void;
  onStock: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>(),
    [entries, setEntries] = useState<Entry[]>(),
    [source, setSource] = useState(""),
    [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState(""),
    [confirm, setConfirm] = useState(false),
    [reviewed, setReviewed] = useState(false);
  const [products, setProducts] = useState<ProductStock[]>(),
    [historic, setHistoric] = useState(false);
  const signal = useRef<AbortController>();
  useEffect(() => () => signal.current?.abort(), []);
  const view = useMemo(() => (snapshot ? inspect(snapshot) : null), [snapshot]);
  function reset() {
    setSnapshot(undefined);
    setProducts(undefined);
    setConfirm(false);
    setSource("");
    setSaved("");
    setIssue("");
    setReviewed(false);
    setHistoric(false);
    setEntries(undefined);
  }
  async function run(job: () => Promise<void>, error: string) {
    if (busy) return;
    setBusy(true);
    setIssue("");
    try {
      await job();
    } catch {
      setIssue(error);
    } finally {
      setBusy(false);
    }
  }
  async function openFile(file: File) {
    reset();
    signal.current = new AbortController();
    await run(async () => {
      const data = await readAmr(file, signal.current.signal);
      inspect(data);
      setSnapshot(data);
      setSource(file.name);
    }, "تعذّر التحقق من الملف. اختر نسخة كاملة من data.amr بعد إغلاق الأمير بحجم أقصاه 100 ميغابايت.");
  }
  function history(before?: number) {
    run(async () => {
      const list = await listArchives(before);
      if (!before) reset();
      setEntries((prev) => (before ? [...prev, ...list] : list));
    }, "تعذّر تحميل سجل الأرشيف. راجع الاتصال وصلاحية المدير.");
  }
  const needReview =
    view &&
    (view.warnings.length > 0 ||
      view.differences > 0 ||
      view.valid.length !== view.stock.length);
  const ready = !needReview || reviewed;
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-h-[92dvh] w-[96vw] max-w-4xl grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto p-4 sm:p-6"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="pe-2 ps-8">
          <DialogTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-primary" />
            استيراد وأرشيف الأمير
          </DialogTitle>
          <DialogDescription className="mt-1 text-start">
            للمدير فقط. يُقرأ الملف على جهازك. حفظ نسخة بالأرشيف وتحديث المخزون
            عمليتان منفصلتان.
          </DialogDescription>
        </div>
        {issue && (
          <p
            role="alert"
            className="rounded bg-destructive/10 p-3 text-sm text-destructive"
          >
            {issue}
          </p>
        )}
        {busy && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            جارٍ التنفيذ…
          </p>
        )}
        {!snapshot && !entries && (
          <div className="space-y-4 py-3">
            <div className="rounded-xl border border-dashed bg-muted/30 p-6 text-center">
              <Upload className="mx-auto mb-2 text-primary" />
              <label htmlFor="amr" className="font-semibold">
                اختر نسخة احتياطية من <bdi>data.amr</bdi>
              </label>
              <p className="my-2 text-sm text-muted-foreground">
                استخدم نسخة أفق البصرة بعد خروج جميع المستخدمين. لا حاجة لملف
                القفل أو البرنامج التنفيذي.
              </p>
              <Input
                id="amr"
                type="file"
                className="mx-auto max-w-sm bg-background"
                dir="ltr"
                disabled={busy}
                accept=".amr"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) openFile(f);
                }}
              />
            </div>
            <Button
              variant="outline"
              className="w-full gap-2"
              disabled={busy}
              onClick={() => history()}
            >
              <Archive className="h-4 w-4" />
              تصفّح النسخ المحفوظة
            </Button>
          </div>
        )}
        {entries && !snapshot && (
          <div className="space-y-2">
            <Button variant="outline" disabled={busy} onClick={reset}>
              اختيار ملف جديد
            </Button>
            <p className="text-sm">
              كل نسخة مستقلة حسب وقت الحفظ بتوقيت بغداد. لا تُجمع الفواتير بين
              النسخ.
            </p>
            {!entries.length && (
              <p className="p-5 text-center">لم تُحفظ نسخ بعد.</p>
            )}
            {entries.map((e) => (
              <button
                disabled={busy}
                key={e.id}
                className="block w-full rounded-lg border p-3 text-start hover:bg-muted"
                onClick={() =>
                  run(async () => {
                    const s = await loadArchive(e.id);
                    inspect(s);
                    setSnapshot(s);
                    setHistoric(true);
                    setSource("نسخة " + e.id + " · " + stamp(e.created_at));
                  }, "تعذّر فتح النسخة.")
                }
              >
                <strong>
                  نسخة {e.id} · {stamp(e.created_at)}
                </strong>
                <div className="text-sm">
                  {e.counts.item} مادة · {e.counts.sale} بيع · {e.counts.shop}{" "}
                  شراء · {e.counts.person} شخص · {e.counts.mony} حركة
                </div>
              </button>
            ))}
            {entries.length > 0 && entries.length % 25 === 0 && (
              <Button
                disabled={busy}
                onClick={() => history(entries.at(-1).id)}
              >
                عرض الأقدم
              </Button>
            )}
          </div>
        )}
        {view && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="break-all">
                <bdi>{source}</bdi> · {Object.keys(snapshot.tables).length} جدول
                · {historic ? "أرشيف للقراءة فقط" : "معاينة محلية"}
              </span>
              {!products && (
                <Button
                  size="sm"
                  disabled={busy}
                  variant="ghost"
                  onClick={() => (historic ? setSnapshot(undefined) : reset())}
                >
                  {historic ? "رجوع للأرشيف" : "تغيير الملف"}
                </Button>
              )}
            </div>
            {products ? (
              <PdfStockPreview
                ar
                report={{ date: "الأمير", lines: view.valid }}
                products={products}
                busy={busy}
                setBusy={setBusy}
                saveAmr={saveAmr}
                cancel={() => setProducts(undefined)}
                finish={() => {
                  setProducts(undefined);
                  onStock();
                }}
              />
            ) : (
              <>
                {needReview && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    {view.warnings.map((k) => (
                      <p key={k}>
                        {labels[k]} — عدّاد الملف {snapshot.counts[k]}، المقروء{" "}
                        {snapshot.tables[k].length}.
                      </p>
                    ))}
                    {view.differences > 0 && (
                      <p>
                        {view.differences} رصيداً يختلف عن الشراء ناقص البيع.
                        تحقّق من الافتتاحيات والتسويات.
                      </p>
                    )}
                    {view.stock.length !== view.valid.length && (
                      <p>
                        يُستبعد {view.stock.length - view.valid.length} رصيداً
                        سالباً أو خارج الحد من تحديث المتجر.
                      </p>
                    )}
                    {!historic && (
                      <label className="mt-1 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={reviewed}
                          onChange={(e) => setReviewed(e.target.checked)}
                        />
                        راجعت الفروقات وتأكدت من نسخة الشركة.
                      </label>
                    )}
                  </div>
                )}
                <Browser snapshot={snapshot} view={view} />
                {!historic && (
                  <div className="space-y-2 border-t pt-3">
                    <p className="text-xs text-muted-foreground">
                      توجد {view.duplicates} مادة برموز متكررة. مطابقة المتجر
                      باسم Data، والغائب يبقى كما هو. الأرشيف لا ينشئ طلبات ولا
                      يخصم كميات.
                    </p>
                    {saved && (
                      <p role="status" className="text-sm font-semibold">
                        {saved}
                      </p>
                    )}
                    {confirm ? (
                      <div className="rounded-lg bg-muted p-3 text-sm">
                        <p>
                          حفظ جداول العمل على الموقع، بما فيها أسماء الأشخاص
                          وهواتفهم وأرصدتهم والفواتير والأسعار والسجلات السابقة؟
                          لن تُرسل كلمات المرور أو الملف الأصلي.
                        </p>
                        <div className="mt-2 flex gap-2">
                          <Button
                            disabled={busy || !ready}
                            onClick={() =>
                              run(async () => {
                                const r = await archive(snapshot);
                                setSaved(
                                  (r.existing
                                    ? "هذه النسخة موجودة مسبقاً برقم "
                                    : "تم حفظ النسخة رقم ") + r.id,
                                );
                                setConfirm(false);
                              }, "تعذّر تأكيد الأرشفة. راجع سجل النسخ والاتصال. الحد الأقصى للجداول بعد التحويل 24 ميغابايت.")
                            }
                          >
                            تأكيد الأرشفة
                          </Button>
                          <Button
                            disabled={busy}
                            variant="outline"
                            onClick={() => setConfirm(false)}
                          >
                            إلغاء
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={busy || !ready || !!saved}
                          onClick={() => setConfirm(true)}
                          className="gap-2"
                        >
                          <Archive className="h-4 w-4" />
                          حفظ نسخة بالأرشيف
                        </Button>
                        <Button
                          variant="outline"
                          className="gap-2"
                          disabled={busy || !ready || !view.valid.length}
                          onClick={() =>
                            run(
                              async () => setProducts(await readStock()),
                              "تعذّرت قراءة رصيد المتجر. أعد المحاولة.",
                            )
                          }
                        >
                          <Package className="h-4 w-4" />
                          مقارنة مخزون المتجر
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => history()}
                        >
                          الأرشيف
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
