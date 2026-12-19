import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import type { LabelProduct } from "@/lib/productLabels";

export type LabelSelection = { kind: "all" | "filtered" | "single"; products: readonly LabelProduct[] };

export function ProductLabelsDialog({ selection, close }: { selection: LabelSelection; close: () => void }) {
  const { lang } = useLanguage();
  const ar = lang === "ar";
  const [progress, setProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ path: string; size: number; name: string; url: string }>();
  const lock = useRef(false);
  const one = selection.kind === "single" ? selection.products[0] : undefined;
  const hidden = selection.products.filter(product => product.is_active === false).length;
  useEffect(() => {
    if (!one) return;
    let current = true;
    void import("@/lib/productLabels").then(({ productLabelQr, productLabelName, productLabelUrl }) => {
      const matrix = productLabelQr(one.id);
      let path = "";
      for (let y = 0; y < matrix.size; y++) for (let x = 0; x < matrix.size; x++) {
        if (matrix.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
      }
      if (current) setPreview({ path, size: matrix.size + 8, name: productLabelName(one, ar), url: productLabelUrl(one.id) });
    }).catch(() => { if (current) toast.error(ar ? "تعذر عرض الرمز" : "Could not display QR"); });
    return () => { current = false; };
  }, [one, ar]);

  async function download() {
    if (lock.current || !selection.products.length) return;
    lock.current = true;
    setProgress(0);
    try {
      const { createProductLabelsPdf } = await import("@/lib/productLabels");
      const pdf = await createProductLabelsPdf(selection.products, ar, setProgress);
      await pdf.save(`UFUK-labels-60x40-${one?.id ?? selection.kind}.pdf`, { returnPromise: true });
    } catch {
      toast.error(ar ? "تعذر إنشاء ملف الليبلات" : "Could not export labels");
    } finally { lock.current = false; setProgress(null); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !lock.current) close(); }}>
    <DialogContent dir={ar ? "rtl" : "ltr"}>
      <DialogHeader>
        <DialogTitle>{ar ? "ليبلات QR للمنتجات" : "Product QR labels"}</DialogTitle>
        <DialogDescription>
          {ar ? `${selection.products.length} ليبل · 60 × 40 ملم · صفحة لكل منتج` : `${selection.products.length} labels · 60 × 40 mm · one page per product`}
        </DialogDescription>
      </DialogHeader>
      {preview && <div className="flex items-center gap-3 rounded-md border bg-white p-3 text-black">
        <svg className="h-28 w-28 shrink-0" viewBox={`0 0 ${preview.size} ${preview.size}`} role="img" aria-label="QR" shapeRendering="crispEdges"><path d={preview.path} fill="black" /></svg>
        <span className="min-w-0 break-words font-semibold" dir="auto">{preview.name}</span>
      </div>}
      {preview && !hidden && <a className="inline-flex items-center gap-1 text-sm underline" href={preview.url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />{ar ? "فتح صفحة المنتج" : "Open product page"}</a>}
      {hidden > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">
        {ar ? `الملف يشمل ${hidden} منتج مخفي. الرابط العام ما يعرض تفاصيله إلى أن يظهر بالموقع.` : `Includes ${hidden} hidden products. Their public links only work after they are made visible.`}
      </p>}
      <p className="text-sm text-muted-foreground">{ar ? "افتح PDF في 4BarCode واختار 60 × 40 ملم. جرّب ليبل واحد قبل طباعة الدفعة." : "Open the PDF in 4BarCode at 60 × 40 mm. Test one label before printing the batch."}</p>
      <Button type="button" onClick={download} disabled={progress !== null || !selection.products.length} aria-busy={progress !== null}>
        {progress !== null ? <><Loader2 className="me-2 h-4 w-4 animate-spin" />{progress}%</> : (ar ? "تنزيل PDF للطباعة" : "Download print PDF")}
      </Button>
    </DialogContent>
  </Dialog>;
}
