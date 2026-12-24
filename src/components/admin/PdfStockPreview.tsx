import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { DialogFooter } from "@/components/ui/dialog";
import { compare, type Match, type ProductStock } from "@/features/stock/compare";
import type { Report } from "@/features/stock/report";
import { saveStock } from "@/features/stock/save";

type Props = {
  report: Report;
  products: ProductStock[];
  ar: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  cancel: () => void;
  finish: () => void;
  saveAmr?: (changes: Match[]) => Promise<number>;
};

export function PdfStockPreview({ report, products, ar, busy, setBusy, cancel, finish, saveAmr }: Props) {
  const { matched, changed, review, available } = useMemo(
    () => compare(report.lines, products),
    [report, products],
  );
  const [links, setLinks] = useState<Record<number, ProductStock>>({});
  const [zero, setZero] = useState<string[]>([]);
  const [skip, setSkip] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [search, setSearch] = useState("");
  const [pick, setPick] = useState<number>();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(changed.length ? "changes" : review.length ? "review" : "all");
  const selected = new Set(Object.values(links).map((p) => p.id));
  const changes = [
    ...changed.filter((m) => !skip.includes(m.product.id)),
    ...review.flatMap(({ line }) => (links[line.no] ? [{ line, product: links[line.no] }] : [])),
  ];
  const missing = saveAmr ? [] : available.filter((p) => p.stock > 0 && !selected.has(p.id));
  const zeros = missing.filter((p) => zero.includes(p.id));
  const count = changes.length + zeros.length;
  const fractions = report.lines.filter((l) => !Number.isInteger(l.quantity));
  const tabs = [
    ["changes", ar ? "تغيّر الرصيد" : "Changed", changed.length],
    ["review", ar ? "مراجعة" : "Review", review.length],
    ["missing", ar ? "غائب برصيد" : "Missing", missing.length],
    ["fractions", ar ? "كسور" : "Fractions", fractions.length],
    ["all", ar ? "المطابق" : "Matched", matched.length],
  ] as const;
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id];
  const label = (p: ProductStock) => [p.name_data, p.name_ar || p.name_en].filter(Boolean).join(" · ");
  const contains = (value: string, q = search) => value.toLowerCase().includes(q.trim().toLowerCase());
  const save = async () => {
    setBusy(true);
    try {
      const done = saveAmr ? await saveAmr(changes) : await saveStock(changes, zeros, setProgress);
      toast.success(
        ar
          ? `تم حفظ ${done} سجل، منها ${zeros.length} غائب مؤكد`
          : `Saved ${done}, including ${zeros.length} confirmed missing`,
      );
    } catch {
      if (saveAmr) {
        toast.error("تعذّر تأكيد الحفظ. راجع الاتصال والأرصدة ثم أعد المقارنة.");
        return;
      }
      toast.error(
        ar
          ? "توقف التحديث. قد يكون جزء منه محفوظاً. أعد اختيار التقرير لمراجعة المتبقي."
          : "Update stopped. Some rows may have been saved. Reopen the report to check remaining changes.",
      );
    } finally {
      setBusy(false);
      finish();
    }
  };
  const list = tab === "changes" ? changed : tab === "all" ? matched : [];
  const reasons = ar
    ? { new: "الاسم غير مطابق", duplicate: "اسم مكرر", hidden: "منتج مخفي برصيد صفر" }
    : { new: "Unknown name", duplicate: "Duplicate name", hidden: "Hidden with zero stock" };
  return (
    <>
      <div className="rounded-md bg-secondary/60 p-3 text-sm">
        <strong>
          {ar ? "جرد" : "Inventory"} <bdi>{report.date}</bdi> · {report.lines.length} {ar ? "سطر" : "rows"}
        </strong>
        <p className="mt-1 text-muted-foreground">
          {saveAmr ? "المطابقة باسم Data الفريد. تُحفظ الوحدات الكاملة فقط، ولا يتغيّر سعر أو رصيد مادة غائبة. راجع الكميات الكسرية قبل التأكيد." : ar
            ? "المطابقة باسم Data. تُحفظ الأمتار الكاملة فقط. لا تتغير الأسعار أو الكلفة، ولا يُصفّر الغائب إلا بتحديده."
            : "Matched by Data name. Quantities round down. Prices and costs stay unchanged. Select missing items individually to zero."}
        </p>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-1">
          {tabs.filter(([id]) => !saveAmr || id !== "missing").map(([id, title, n]) => (
            <Button
              type="button"
              key={id}
              size="sm"
              variant={tab === id ? "default" : "outline"}
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                setSearch("");
                setPick(undefined);
              }}
            >
              {title} ({n})
            </Button>
          ))}
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={ar ? "ابحث داخل القائمة…" : "Search this list…"}
        />
        <div key={tab} className="max-h-[34vh] divide-y overflow-auto rounded-md border text-sm">
          {list
            .filter(({ line, product }) => contains(line.name + " " + line.code + " " + label(product)))
            .map(({ line, product }) => (
              <label key={line.no} className="flex items-center gap-2 p-3">
                {Math.floor(line.quantity) !== product.stock && (
                  <input
                    type="checkbox"
                    checked={!skip.includes(product.id)}
                    onChange={() => setSkip(toggle(skip, product.id))}
                  />
                )}
                <span className="min-w-0 flex-1 break-words">
                  <bdi>{line.name}</bdi>
                  <small className="block text-muted-foreground">{product.name_ar || product.name_en}</small>
                </span>
                <bdi dir="ltr" className="font-mono">
                  {product.stock} → {Math.floor(line.quantity)}
                </bdi>
              </label>
            ))}
          {tab === "fractions" &&
            fractions
              .filter((l) => contains(l.name))
              .map((l) => (
                <div key={l.no} className="flex justify-between gap-2 p-3">
                  <bdi>{l.name}</bdi>
                  <bdi dir="ltr">
                    {l.quantity} → {Math.floor(l.quantity)}
                  </bdi>
                </div>
              ))}
          {tab === "missing" && (
            <p className="p-3 text-amber-700 dark:text-amber-400">
              {ar
                ? "حدّد فقط ما تأكدت من نفاده. راجع الأسماء المتغيّرة أولاً."
                : "Check only confirmed absences after reviewing changed names."}
            </p>
          )}
          {tab === "missing" &&
            missing
              .filter((p) => contains(label(p)))
              .map((p) => (
                <label key={p.id} className="flex items-center gap-2 p-3">
                  <input
                    type="checkbox"
                    checked={zero.includes(p.id)}
                    onChange={() => setZero(toggle(zero, p.id))}
                  />
                  <bdi className="flex-1">{label(p)}</bdi>
                  <bdi dir="ltr">{p.stock} → 0</bdi>
                </label>
              ))}
          {tab === "review" &&
            review
              .filter(({ line }) => contains(line.name + " " + line.code))
              .map(({ line, reason, candidate }) => (
                <div key={line.no} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <bdi className="flex-1">
                      {line.no} · #{line.code} · {line.name} ({line.quantity})
                    </bdi>
                    <small>{reasons[reason]}</small>
                    {links[line.no] ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setLinks((old) => {
                            const copy = { ...old };
                            delete copy[line.no];
                            return copy;
                          })
                        }
                      >
                        {ar ? "إلغاء الربط" : "Undo link"}
                      </Button>
                    ) : (
                      reason !== "duplicate" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setQuery("");
                            setPick(pick === line.no ? undefined : line.no);
                          }}
                        >
                          {ar ? "تحديد المنتج" : "Choose product"}
                        </Button>
                      )
                    )}
                  </div>
                  {links[line.no] && (
                    <p className="text-primary">
                      <bdi>{label(links[line.no])}</bdi> ·{" "}
                      <bdi dir="ltr">
                        {links[line.no].stock} → {Math.floor(line.quantity)}
                      </bdi>
                    </p>
                  )}
                  {pick === line.no && !links[line.no] && (
                    <div className="space-y-2 rounded-md bg-secondary/50 p-2">
                      <p>
                        {ar
                          ? "عند الحفظ يتغيّر اسم Data للمنتج المختار إلى اسم التقرير ويتحدّث رصيده."
                          : "Saving updates the selected product’s Data name and quantity."}
                      </p>
                      {!candidate && (
                        <Input
                          placeholder={ar ? "اكتب جزءاً من اسم المنتج" : "Type part of a name"}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      )}
                      {(candidate
                        ? [candidate]
                        : query.trim()
                          ? available
                              .filter((p) => !selected.has(p.id) && contains(label(p), query))
                              .slice(0, 10)
                          : []
                      ).map((p) => (
                        <button
                          type="button"
                          className="block w-full rounded border bg-background p-2 text-start hover:border-primary"
                          key={p.id}
                          onClick={() => {
                            setLinks({ ...links, [line.no]: p });
                            setZero(zero.filter((id) => id !== p.id));
                            setPick(undefined);
                          }}
                        >
                          <bdi>{label(p)}</bdi> · {p.stock} {!p.is_active && (ar ? "(مخفي)" : "(hidden)")}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
          <p className="hidden p-4 text-muted-foreground only:block">{ar ? "لا توجد نتائج" : "No rows"}</p>
        </div>
      </fieldset>
      <p className="text-sm">
        {ar
          ? `تحديث ${changes.length} · ربط يدوي ${selected.size} · تصفير ${zeros.length} · للمراجعة ${review.length - selected.size}`
          : `Update ${changes.length} · Manual links ${selected.size} · Zero ${zeros.length} · Unresolved ${review.length - selected.size}`}
      </p>
      {busy && !saveAmr && <Progress value={(100 * progress) / count} />}
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {ar ? "إلغاء" : "Cancel"}
        </Button>
        <Button disabled={busy || !count} onClick={save}>
          {ar ? `تأكيد حفظ ${count} سجل` : `Confirm ${count} updates`}
        </Button>
      </DialogFooter>
    </>
  );
}
