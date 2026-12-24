import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useMemo } from "react";
import {
  Archive,
  Printer,
  Download,
  ArrowLeftRight,
  Receipt,
  ShoppingBag,
  Wallet,
  Upload,
  RefreshCw,
  BookOpen,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  inspect,
  labels,
  type Key,
  type Snapshot,
  type Row,
} from "@/features/alameer/model";
import { listArchives, loadArchive, type Entry } from "@/features/alameer/api";
import AlameerDialog from "@/components/admin/AlameerDialog";

import { toast } from "sonner";
import {
  invoice,
  movements,
  movementSheet,
  type Sheet,
} from "@/features/alameer/documents";
import { statement, balanceText } from "@/features/alameer/statement";
const tabs = [
  ["sale", "فواتير البيع", Receipt],
  ["shop", "فواتير المشتريات", ShoppingBag],
  ["mony", "الصندوق", Wallet],
  ["history", "السجلات السابقة", Archive],
  ["movement", "حركة مادة", ArrowLeftRight],
  ["statement", "كشف حساب زبون", BookOpen],
] as const;
type Tab = (typeof tabs)[number][0];
const historyKeys: Key[] = [
  "sale_his",
  "shop_his",
  "mony_his",
  "sale_menu_his",
  "shop_menu_his",
];
const fmt = (n: unknown) =>
  n == null || n === ""
    ? "—"
    : typeof n === "number"
      ? n.toLocaleString("en-US", { maximumFractionDigits: 8 })
      : String(n);
const date = (v: unknown) => fmt(v).slice(0, 10);
const money = (n: unknown) => (n == null || n === "" ? "—" : fmt(Number(n)));
const titles: Record<string, string> = {
  menu_date: "تاريخ الفاتورة",
  mony_date: "تاريخ السند",
  menu_no: "رقم الفاتورة",
  mony_no: "رقم السند",
  custom_no: "رقم الطرف",
  person_no: "رقم الطرف",
  shop_no: "الرقم الداخلي",
  coin: "رمز العملة",
  amount_id: "المبلغ بالدينار",
  amount_dl: "المبلغ بالدولار",
  ksm_id: "الخصم بالدينار",
  ksm_dl: "الخصم بالدولار",
  dolar: "سعر الصرف",
  hrka_type: "رمز الحركة",
  srf_type: "رمز الصرف",
  note: "ملاحظة",
  note1: "ملاحظة إضافية",
  del_time: "وقت التسجيل في السجل",
  del_typ: "رمز العملية",
  qty: "الكمية",
  item_no: "رقم المادة",
  price_dl: "السعر بالدولار",
  price_id: "السعر بالدينار",
  pay_type: "رمز طريقة الدفع",
  seq: "المرجع",
  old_bal: "الرصيد السابق",
  old_bal_id: "الرصيد السابق بالدينار",
  old_bal_dl: "الرصيد السابق بالدولار",
  driver: "السائق",
  car_no: "رقم السيارة",
  spender: "المستلم",
  wasl_dl: "الواصل بالدولار",
  wasl_id: "الواصل بالدينار",
};
type View = ReturnType<typeof inspect>;
const party = (r: Row, v: View) => {
  const id = r.custom_no ?? r.person_no;
  return id == null ? "—" : fmt(v.people.get(Number(id))?.p_name ?? id);
};
const linesFor = (k: Key, r: Row, v: View) =>
  k === "sale" || k === "shop"
    ? v.invoices[k].get(Number(r.shop_no))
    : undefined;
const denomination = (r: Row) =>
  r.coin === 1 ? "USD" : r.coin === 2 ? "IQD" : fmt(r.coin);
function PrintActions({ make }: { make: () => Sheet }) {
  const [busy, setBusy] = useState(false);
  async function run(print: boolean) {
    const win = print ? window.open("", "_blank") : null;
    if (print && !win) {
      toast.error("اسمح بفتح نافذة الطباعة من المتصفح");
      return;
    }
    if (win) {
      win.opener = null;
      win.document.body.textContent = "جارٍ تجهيز الطباعة…";
    }
    setBusy(true);
    try {
      const { output } = await import("@/features/alameer/print");
      await output(make(), win);
    } catch {
      win?.close();
      toast.error("تعذّر تجهيز المستند. راجع البيانات وحاول مجدداً.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} className="gap-2" onClick={() => run(true)}>
        <Printer className="h-4 w-4" />
        طباعة
      </Button>
      <Button
        variant="outline"
        disabled={busy}
        className="gap-2"
        onClick={() => run(false)}
      >
        <Download className="h-4 w-4" />
        حفظ PDF
      </Button>
    </div>
  );
}
function CustomerStatement({ data, v }: { data: Snapshot; v: View }) {
  const [q, setQ] = useState(""),
    [id, setId] = useState<number>(),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [detail, setDetail] = useState<{ kind: Key; r: Row }>();
  const matches = useMemo(
    () =>
      [...v.people].filter(([no, p]) =>
        q
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((t) =>
            [p.p_name, p.p_tel, no].join(" ").toLowerCase().includes(t),
          ),
      ),
    [v, q],
  );
  const result = useMemo(
    () =>
      id == null || !!(from && to && from > to)
        ? null
        : statement(data, v, id, from, to),
    [data, v, id, from, to],
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
        <label className="text-sm">
          اسم الزبون
          <Input
            autoComplete="off"
            value={q}
            placeholder="اكتب الاسم أو الهاتف أو رقم الحساب"
            onChange={(e) => {
              setQ(e.target.value);
              setId(undefined);
            }}
          />
        </label>
        <label className="text-sm">
          من تاريخ
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-sm">
          إلى تاريخ
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      {id == null && q.trim() && (
        <div className="max-h-60 divide-y overflow-auto rounded-lg border">
          {matches.map(([no, p]) => (
            <button
              key={no}
              className="flex w-full flex-wrap justify-between gap-2 p-3 text-start hover:bg-muted"
              onClick={() => {
                setQ(String(p.p_name));
                setId(no);
              }}
            >
              <bdi>{fmt(p.p_name)}</bdi>
              <small>
                رقم {no} · <bdi>{fmt(p.p_tel)}</bdi>
              </small>
            </button>
          ))}
          {!matches.length && <p className="p-3">لا يوجد حساب مطابق</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {id != null && (
          <Button
            variant="outline"
            onClick={() => {
              setId(undefined);
              setQ("");
            }}
          >
            تغيير الزبون
          </Button>
        )}
        {(from || to) && (
          <Button
            variant="ghost"
            onClick={() => {
              setFrom("");
              setTo("");
            }}
          >
            كل التواريخ
          </Button>
        )}
        {result && !result.invalid && (
          <PrintActions make={() => result.sheet} />
        )}
      </div>
      {from && to && from > to && (
        <p role="alert">تاريخ البداية بعد تاريخ النهاية</p>
      )}
      {result?.invalid ? (
        <p role="alert">
          بعض الحركات ناقصة أو غير مدعومة. تعذّر اعتماد الرصيد. راجع النسخة في
          الأمير.
        </p>
      ) : (
        result && (
          <>
            <h2 className="font-bold">{result.sheet.subtitle}</h2>
            {result.coins.map((c) => (
              <div
                key={c}
                className="grid gap-3 rounded-lg bg-primary/5 p-4 sm:grid-cols-2"
              >
                <div>
                  رصيد بداية الفترة · {c}
                  <strong className="block text-lg">
                    {balanceText(result.opening[c])}
                  </strong>
                </div>
                <div>
                  رصيد نهاية الفترة · {c}
                  <strong className="block text-lg text-primary">
                    {balanceText(result.closing[c])}
                  </strong>
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              الفاتورة النقدية مسدّدة في السطر نفسه. الدفعات تظهر في عمود «له»
              والمبالغ المستحقة في «عليه». كل عملة لها رصيد مستقل.
            </p>
            <div className="max-h-[56vh] overflow-auto rounded-lg border">
              <table className="w-full whitespace-nowrap text-sm">
                <thead className="sticky top-0 bg-secondary">
                  <tr>
                    {[...result.sheet.headers, ""].map((h) => (
                      <th key={h} className="p-3 text-start">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.all.map((e, i) => (
                    <tr key={i} className="border-t hover:bg-muted/40">
                      {result.sheet.rows[i + result.coins.length].map(
                        (cell, j) => (
                          <td key={j} className="p-3">
                            <bdi>{cell}</bdi>
                          </td>
                        ),
                      )}
                      <td>
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => setDetail(e)}
                        >
                          {e.kind === "mony" ? "السند" : "الفاتورة"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!result.all.length && (
                <p className="p-4 text-center">
                  لا توجد حركات في الفترة المحددة
                </p>
              )}
            </div>
          </>
        )
      )}
      {detail && (
        <Details
          kind={detail.kind}
          r={detail.r}
          v={v}
          close={() => setDetail(undefined)}
        />
      )}
    </div>
  );
}

function Movement({ data, v }: { data: Snapshot; v: View }) {
  const [q, setQ] = useState(""),
    [id, setId] = useState<number>(),
    [kind, setKind] = useState<"sale" | "shop">("sale"),
    [detail, setDetail] = useState<Row>(),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [page, setPage] = useState(0);
  const item = v.stock.find((i) => i.no === id);
  const tokens = q.trim().toLowerCase().split(/\s+/);
  const options = v.stock.filter((i) =>
    tokens.every((t) =>
      (i.name + " " + i.no + " " + i.code).toLowerCase().includes(t),
    ),
  );
  const rows = useMemo(
    () =>
      id == null
        ? []
        : movements(data, v, id, kind).filter(
            (m) => (!from || m.cells[1] >= from) && (!to || m.cells[1] <= to),
          ),
    [data, v, id, kind, from, to],
  );
  const sheet = movementSheet(item?.name || "", kind, rows, id);
  return (
    <div className="space-y-4">
      <label htmlFor="material-search" className="text-sm font-semibold">
        اختر المادة لعرض حركتها في نسخة الأرشيف المحددة
      </label>
      <div className="flex gap-2">
        <Input
          id="material-search"
          autoComplete="off"
          placeholder="اكتب جزءاً من اسم المادة أو الرمز أو الرقم الداخلي"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setId(undefined);
            setPage(0);
          }}
        />
        {q && (
          <Button
            variant="outline"
            onClick={() => {
              setId(undefined);
              setQ("");
              setPage(0);
            }}
          >
            مسح
          </Button>
        )}
      </div>
      {!item && q.trim() && (
        <div className="max-h-64 divide-y overflow-auto rounded-lg border">
          {options.map((i) => (
            <button
              className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-start text-sm hover:bg-muted focus:bg-muted"
              key={i.no}
              onClick={() => {
                setId(i.no);
                setQ(i.name);
                setPage(0);
              }}
            >
              <bdi>{i.name}</bdi>
              <span className="text-xs text-muted-foreground">
                رقم {i.no} · الرمز <bdi>{i.code || "—"}</bdi>
              </span>
            </button>
          ))}
          {!options.length && <p className="p-4">لم نجد مادة مطابقة</p>}
        </div>
      )}
      {item && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 p-3">
            <div>
              <strong>
                <bdi>{item.name}</bdi>
              </strong>
              <p className="text-sm">
                رقم المادة {item.no} · الرصيد {fmt(item.quantity)}
              </p>
            </div>
            {rows.length > 0 && <PrintActions make={() => sheet} />}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {(["sale", "shop"] as const).map((k) => (
              <Button
                key={k}
                variant={kind === k ? "default" : "outline"}
                onClick={() => {
                  setKind(k);
                  setPage(0);
                }}
              >
                {k === "sale" ? "المبيعات" : "المشتريات"}
              </Button>
            ))}
            <label className="text-xs">
              من تاريخ
              <Input
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label className="text-xs">
              إلى تاريخ
              <Input
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            {(from || to) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setFrom("");
                  setTo("");
                  setPage(0);
                }}
              >
                كل التواريخ
              </Button>
            )}
          </div>
          <p className="text-sm">
            {new Set(rows.map((m) => m.r.shop_no)).size} فاتورة · مجموع الكميات{" "}
            {sheet.summary[0][1]} · سعر الوحدة المسجل قبل خصم الفاتورة
          </p>
          <div className="overflow-auto rounded-xl border">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="bg-muted">
                <tr>
                  {[...sheet.headers, ""].map((h) => (
                    <th key={h} className="p-3 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice(page * 25, page * 25 + 25)
                  .map(({ l, r, cells }) => (
                    <tr className="border-t" key={String(l.auto_seq)}>
                      {cells.map((s, i) => (
                        <td
                          key={i}
                          className={
                            "p-3 " + (i === 4 ? "font-bold text-primary" : "")
                          }
                        >
                          <bdi>{s}</bdi>
                        </td>
                      ))}
                      <td>
                        <Button variant="link" onClick={() => setDetail(r)}>
                          عرض الفاتورة
                        </Button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!rows.length && (
              <p className="p-6 text-center">
                {from && to && from > to
                  ? "تاريخ البداية بعد النهاية"
                  : "لا توجد حركة مطابقة في هذه النسخة"}
              </p>
            )}
          </div>
          {rows.length > 25 && (
            <div className="flex justify-between">
              <Button disabled={!page} onClick={() => setPage(page - 1)}>
                السابق
              </Button>
              {page + 1} / {Math.ceil(rows.length / 25)}
              <Button
                disabled={(page + 1) * 25 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                التالي
              </Button>
            </div>
          )}
          {detail && (
            <Details
              kind={kind}
              r={detail}
              v={v}
              close={() => setDetail(undefined)}
            />
          )}
        </>
      )}
    </div>
  );
}

function Details({
  r,
  kind,
  v,
  close,
}: {
  r: Row;
  kind: Key;
  v: View;
  close: () => void;
}) {
  const lines = linesFor(kind, r, v);
  const unit = r.coin === 1 ? "price_dl" : r.coin === 2 ? "price_id" : null;
  const total =
    lines &&
    unit &&
    lines.every((l) => l[unit] != null && Number.isFinite(Number(l[unit])))
      ? lines.reduce((sum, l) => sum + Number(l.qty) * Number(l[unit]), 0)
      : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-h-[90dvh] w-[96vw] max-w-4xl grid-cols-[minmax(0,1fr)] overflow-auto"
      >
        <div className="ps-7">
          <DialogTitle>
            {kind === "sale"
              ? "فاتورة بيع"
              : kind === "shop"
                ? "فاتورة شراء"
                : kind === "mony"
                  ? "سند صندوق"
                  : labels[kind]}{" "}
            · <bdi>{fmt(r.menu_no ?? r.mony_no ?? r.seq)}</bdi>
          </DialogTitle>
          <DialogDescription className="mt-2">
            {r.item_no != null
              ? fmt(v.items.get(Number(r.item_no))?.item_name)
              : party(r, v)}{" "}
            · <bdi>{date(r.menu_date ?? r.mony_date ?? r.del_time)}</bdi>
          </DialogDescription>
        </div>
        {lines && (
          <>
            <div className="max-h-[42vh] overflow-auto rounded-lg border">
              <table className="w-full text-sm tabular-nums">
                <thead className="sticky top-0 bg-secondary">
                  <tr>
                    {[
                      "المادة",
                      "الكمية",
                      "السعر بالدينار",
                      "السعر بالدولار",
                      "قيمة السطر " + denomination(r),
                    ].map((h) => (
                      <th key={h} className="whitespace-nowrap p-3 text-start">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={String(l.auto_seq)} className="border-t">
                      <td className="min-w-48 p-3">
                        <bdi>
                          {fmt(v.items.get(Number(l.item_no))?.item_name)}
                        </bdi>
                        <small className="block text-muted-foreground">
                          #{fmt(l.item_no)} {l.note1 && String(l.note1)}
                        </small>
                      </td>
                      {[
                        fmt(l.qty),
                        money(l.price_id),
                        money(l.price_dl),
                        unit && l[unit] != null
                          ? money(Number(l.qty) * Number(l[unit]))
                          : "—",
                      ].map((s, i) => (
                        <td key={i} className="p-3">
                          <bdi>{s}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-primary/5 p-3 text-sm">
              <span>{lines.length} سطر</span>
              <strong>
                مجموع المواد قبل الخصم والرسوم ·{" "}
                <bdi>
                  {money(total)} {denomination(r)}
                </bdi>
              </strong>
            </div>
          </>
        )}
        <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
          {Object.entries(r)
            .filter(([k, val]) => titles[k] && val !== "" && val != null)
            .map(([k, val]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{titles[k]}</dt>
                <dd className="break-words">
                  <bdi>
                    {k === "coin"
                      ? denomination(r)
                      : fmt(val).replace("T00:00:00.000Z", "")}
                  </bdi>
                </dd>
              </div>
            ))}
        </dl>
        <details className="text-sm">
          <summary className="cursor-pointer">حقول الأمير الإضافية</summary>
          {Object.entries(r)
            .filter(([k]) => !titles[k])
            .map(([k, val]) => (
              <div key={k} className="flex justify-between gap-4 border-b p-2">
                <bdi>{k}</bdi>
                <bdi className="break-all">{fmt(val)}</bdi>
              </div>
            ))}
        </details>
        {lines && (kind === "sale" || kind === "shop") && (
          <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3">
            <PrintActions make={() => invoice(kind, r, v)} />
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
function Records({ kind, data, v }: { kind: Key; data: Snapshot; v: View }) {
  const [q, setQ] = useState(""),
    [day, setDay] = useState(""),
    [page, setPage] = useState(0),
    [detail, setDetail] = useState<Row>();
  const cash = kind.startsWith("mony"),
    line = kind.endsWith("menu_his"),
    history = kind.endsWith("_his");
  const time = (r: Row) =>
    String(r.del_time ?? r.menu_date ?? r.mony_date ?? "");
  const item = (r: Row) =>
    fmt(v.items.get(Number(r.item_no))?.item_name ?? r.item_no);
  const records = (data.tables[kind] ?? [])
    .filter((r) => {
      if (day && date(time(r)) !== day) return false;
      const key = q.trim().toLowerCase();
      return (
        !key ||
        [
          r.menu_no,
          r.mony_no,
          r.seq,
          r.note,
          r.shop_no,
          party(r, v),
          line ? item(r) : "",
        ].some((s) =>
          String(s ?? "")
            .toLowerCase()
            .includes(key),
        ) ||
        linesFor(kind, r, v)?.some((l) => item(l).toLowerCase().includes(key))
      );
    })
    .sort(
      (a, b) =>
        time(b).localeCompare(time(a)) ||
        Number(b.shop_no ?? b.seq_no ?? 0) - Number(a.shop_no ?? a.seq_no ?? 0),
    );
  const headers = line
    ? ["المرجع", "المادة", "الكمية", "السعر بالدينار", "السعر بالدولار"]
    : cash
      ? ["رقم السند", "التاريخ", "الطرف", "دينار", "دولار"]
      : [
          "رقم الفاتورة",
          "التاريخ",
          kind.startsWith("sale") ? "الزبون" : "المجهّز",
          "العملة",
          history ? "رمز العملية" : "السطور",
        ];
  const pages = Math.max(1, Math.ceil(records.length / 20));
  return (
    <div className="space-y-4">
      {kind === "mony" &&
        data.tables.blance_mony?.map((b, i) => (
          <div
            key={i}
            className="flex flex-wrap gap-5 rounded-xl bg-primary/5 p-4"
          >
            <strong>رصيد الصندوق</strong>
            <bdi>{money(b.mony_id)} IQD</bdi>
            <bdi>{money(b.mony_dl)} USD</bdi>
          </div>
        ))}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <Search className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            className="ps-9"
            placeholder="بحث بالرقم أو الاسم أو المادة"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </div>
        {!line && (
          <Input
            aria-label="التاريخ"
            type="date"
            className="w-auto"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setPage(0);
            }}
          />
        )}
        {(day || q) && (
          <Button
            variant="ghost"
            onClick={() => {
              setQ("");
              setDay("");
              setPage(0);
            }}
          >
            مسح البحث
          </Button>
        )}
      </div>
      {history && (
        <p className="text-xs text-muted-foreground">
          السجل حسب ما حفظه الأمير. تُعرض سطور الفواتير السابقة بشكل مستقل لتجنّب
          الخلط بين نسخ الفاتورة نفسها.
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-muted">
            <tr>
              {[...headers, ""].map((h) => (
                <th className="p-3 text-start" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.slice(page * 20, page * 20 + 20).map((r, i) => (
              <tr key={i} className="border-t hover:bg-muted/40">
                {(line
                  ? [
                      fmt(r.seq),
                      item(r),
                      fmt(r.qty),
                      money(r.price_id),
                      money(r.price_dl),
                    ]
                  : cash
                    ? [
                        fmt(r.mony_no),
                        date(time(r)),
                        party(r, v),
                        money(r.amount_id),
                        money(r.amount_dl),
                      ]
                    : [
                        fmt(r.menu_no),
                        date(time(r)),
                        party(r, v),
                        denomination(r),
                        history ? fmt(r.del_typ) : linesFor(kind, r, v)?.length,
                      ]
                ).map((s, j) => (
                  <td key={j} className="p-3">
                    <bdi>{s}</bdi>
                  </td>
                ))}
                <td>
                  <Button variant="link" size="sm" onClick={() => setDetail(r)}>
                    التفاصيل
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!records.length && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            لا توجد سجلات مطابقة
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <Button
          size="sm"
          variant="outline"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          السابق
        </Button>
        {records.length} سجل · {page + 1} من {pages}
        <Button
          variant="outline"
          size="sm"
          disabled={page + 1 >= pages}
          onClick={() => setPage(page + 1)}
        >
          التالي
        </Button>
      </div>
      {detail && (
        <Details
          kind={kind}
          r={detail}
          v={v}
          close={() => setDetail(undefined)}
        />
      )}
    </div>
  );
}
export default function Accounts() {
  const cache = useQueryClient();
  const [entries, setEntries] = useState<Entry[]>([]),
    [selected, setSelected] = useState(0),
    [version, setVersion] = useState(0),
    [open, setOpen] = useState(false);
  const [data, setData] = useState<Snapshot>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("sale"),
    [history, setHistory] = useState<Key>("sale_his");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    setData(undefined);
    (async () => {
      const list = await listArchives();
      while (list.length && list.length % 25 === 0) {
        const more = await listArchives(list.at(-1).id);
        if (!more.length) break;
        list.push(...more);
      }
      if (active) {
        setEntries(list);
        setSelected(list[0]?.id ?? 0);
        if (!list.length) setLoading(false);
      }
    })().catch(() => {
      if (active) {
        setLoading(false);
        setError(true);
      }
    });
    return () => {
      active = false;
    };
  }, [version]);
  useEffect(() => {
    if (!selected || !entries.length) return;
    let active = true;
    setData(undefined);
    setLoading(true);
    setError(false);
    loadArchive(selected)
      .then((s) => {
        if (active) {
          inspect(s);
          setData(s);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selected, entries]);
  const v = useMemo(() => data && inspect(data), [data]);
  const kind = tab === "history" ? history : tab;
  return (
    <section dir="rtl" className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">بيانات الحسابات</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            بيانات الأمير حسب النسخة المحفوظة · توقيت بغداد
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="تحديث"
            disabled={loading}
            onClick={() => setVersion((x) => x + 1)}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button className="gap-2" onClick={() => setOpen(true)}>
            <Upload className="h-4 w-4" />
            استيراد بيانات الأمير
          </Button>
        </div>
      </div>
      {entries.length > 0 && (
        <label className="flex flex-wrap items-center gap-3 text-sm">
          نسخة الأرشيف
          <select
            className="max-w-full rounded-md border bg-background p-2"
            disabled={loading}
            value={selected}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {entries.map((e) => (
              <option key={e.id} value={e.id}>
                #{e.id} ·{" "}
                {new Date(e.created_at).toLocaleString("ar-IQ-u-nu-latn", {
                  timeZone: "Asia/Baghdad",
                })}
              </option>
            ))}
          </select>
        </label>
      )}
      <Tabs dir="rtl" value={tab} onValueChange={(x) => setTab(x as Tab)}>
        <TabsList className="grid h-auto grid-cols-2 gap-1 p-1.5 lg:grid-cols-3 xl:grid-cols-6">
          {tabs.map(([key, title, Icon]) => (
            <TabsTrigger
              className="gap-1 whitespace-normal px-1 py-3 text-xs sm:gap-2 sm:text-sm"
              key={key}
              value={key}
            >
              <Icon className="hidden h-4 w-4 sm:block" />
              {title}
              {data && key !== "statement" && key !== "movement" && (
                <span className="rounded-md bg-primary/10 px-1.5 text-primary">
                  {key === "history"
                    ? historyKeys.reduce(
                        (n, k) => n + (data.tables[k]?.length ?? 0),
                        0,
                      )
                    : data.tables[key].length}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent
          value={tab}
          className="surface-card mt-4 min-w-0 p-4 sm:p-6"
        >
          {loading ? (
            <p role="status">جارٍ تحميل بيانات الحسابات…</p>
          ) : error ? (
            <p role="alert">تعذّر فتح الأرشيف. تحقق من الاتصال واضغط تحديث.</p>
          ) : !data ? (
            <div className="space-y-3 py-12 text-center">
              <BookOpen className="mx-auto h-10 w-10 text-primary" />
              <h2 className="font-bold">لا توجد نسخة محفوظة بعد</h2>
              <p className="text-sm text-muted-foreground">
                اختر ملف data.amr ثم اضغط «حفظ نسخة بالأرشيف» لعرض الحسابات هنا.
              </p>
            </div>
          ) : (
            <>
              {tab === "history" && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {historyKeys.map((k) => (
                    <Button
                      size="sm"
                      variant={k === history ? "default" : "outline"}
                      key={k}
                      onClick={() => setHistory(k)}
                    >
                      {labels[k]} ({data.tables[k]?.length ?? 0})
                    </Button>
                  ))}
                </div>
              )}
              {kind === "statement" ? (
                <CustomerStatement key={selected} data={data} v={v} />
              ) : kind === "movement" ? (
                <Movement key={selected} data={data} v={v} />
              ) : (
                <Records key={selected + kind} data={data} kind={kind} v={v} />
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
      {open && (
        <AlameerDialog
          close={() => {
            setOpen(false);
            setVersion((x) => x + 1);
          }}
          onStock={() =>
            void cache.invalidateQueries({ queryKey: ["catalog"] })
          }
        />
      )}
    </section>
  );
}
