import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, History, RefreshCw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { dateLabel } from "@/features/maintenance/model";
import { ChangeConfirmation, type ChangePrompt } from "@/features/maintenance/ChangeConfirmation";

type Change = Database["public"]["Functions"]["maintenance_list_changes"]["Returns"][number];
const operations = {
  edit: "تعديل البيانات", delete: "حذف الجهاز", restore_edit: "استعادة نسخة", restore_device: "استعادة جهاز",
};
const fields = [
  ["device_name", "اسم الجهاز"], ["serial_number", "الرقم التسلسلي"],
  ["owner_name", "صاحب الجهاز"], ["owner_phone", "الهاتف"], ["notes", "الملاحظات"],
] as const;

function Comparison({ change }: { change: Change }) {
  const before = change.previous_data;
  const after = change.next_data;
  const different = fields.filter(([key]) => before?.[key] !== after?.[key]);
  return <div className="mt-4 divide-y rounded-lg border text-sm">
    {before && after && <div className="grid grid-cols-3 gap-2 bg-secondary/40 p-3 font-semibold">
      <span>الحقل</span><span>قبل التغيير</span><span>بعد التغيير</span>
    </div>}
    {different.map(([key, label]) => <div key={key} className="grid grid-cols-3 gap-2 p-3">
      <span className="text-muted-foreground">{label}</span>
      {[before, after].map((version, index) => version && <div key={index}
        className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${before && after ? "" : "col-span-2"}`}>
        <bdi>{version[key] || "—"}</bdi>
      </div>)}
    </div>)}
  </div>;
}

export default function MaintenanceChanges() {
  const [changes, setChanges] = useState<Change[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState<ChangePrompt | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("maintenance_list_changes");
    setFailed(!!error);
    setChanges(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    document.title = "سجل التغييرات · قسم الصيانة";
    void reload();
  }, [reload]);

  const requestRestore = (change: Change) => {
    const target = change.previous_data;
    if (!target) return;
    const deleted = change.action === "delete";
    const identity = `${target.device_name} (سيريل ${target.serial_number})`;
    setPrompt({
      title: deleted ? "استعادة الجهاز وحركاته؟" : "استعادة البيانات السابقة؟",
      details: deleted ? [] : fields
        .filter(([key]) => change.current_data[key] !== target[key])
        .map(([key, label]) => `${label} من «${change.current_data[key] || "—"}» إلى «${target[key] || "—"}»`),
      description: deleted
        ? `سيعود ${identity} إلى قسم الصيانة مع كامل خطه الزمني وعدد حركاته ${change.event_count}.`
        : `سيتم استبدال بيانات التعريف والاتصال والملاحظات الحالية بنسخة ${identity} قبل تغيير ${dateLabel(change.changed_at)}. سيبقى الموقع والحالة وسجل الحركة كما هي.`,
      confirm: deleted ? "استعادة الجهاز" : "استعادة النسخة",
      run: async () => {
        setBusy(true);
        try {
          const { error } = await supabase.rpc("maintenance_apply_change", {
            _action: "restore", _device_id: change.device_id, _change_id: change.id,
            _expected_updated_at: change.current_data?.updated_at ?? null,
          });
          if (error) {
            toast.error(error.code === "23505" ? "السيريل مسجّل لجهاز آخر. راجع الجهاز قبل الاستعادة" : error.message);
          } else {
            toast.success(deleted ? "تمت استعادة الجهاز وجميع حركاته" : "تمت استعادة البيانات السابقة");
          }
          await reload();
        } finally { setBusy(false); }
      },
    });
  };

  return <main className="mx-auto max-w-4xl space-y-5" dir="rtl">
    <Button asChild variant="ghost" size="sm"><Link to="/admin/maintenance"><ArrowRight className="ml-1 h-4 w-4" />قسم الصيانة</Link></Button>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><History className="text-primary" />سجل التغييرات</h1>
      <Button variant="outline" disabled={loading || busy} onClick={reload}><RefreshCw className="ml-2 h-4 w-4" />تحديث</Button>
    </header>
    <p className="text-sm leading-6 text-muted-foreground">يعرض السجل آخر ١٠ عمليات تعديل وحذف واستعادة في قسم الصيانة. تُحذف أقدم نسخة تلقائياً عند تجاوز الحد وتنتهي إمكانية استعادتها.</p>
    {loading || failed || !changes.length ? <div role="status" className="surface-card p-8 text-center">
      {loading ? "جارٍ تحميل السجل…" : failed ? "تعذّر تحميل السجل. جرّب التحديث." : "لا توجد تغييرات مسجّلة حتى الآن."}
    </div> : changes.map((change) => {
      const device = change.next_data ?? change.previous_data;
      const deleted = change.action === "delete";
      const canRestore = deleted
        ? change.event_count !== null && !change.current_data
        : change.previous_data && change.current_data && fields.some(([key]) => change.current_data[key] !== change.previous_data[key]);
      return <article key={change.id} className="surface-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={deleted ? "destructive" : "secondary"}>{operations[change.action]}</Badge>
              <time className="text-xs text-muted-foreground">{dateLabel(change.changed_at)}</time>
            </div>
            <h2 className="break-words text-lg font-bold">{device.device_name}</h2>
            <p className="break-words text-sm text-muted-foreground">{device.owner_name} · <bdi className="font-mono">{device.serial_number}</bdi></p>
          </div>
          {canRestore ? <Button size="sm" variant="outline" onClick={() => requestRestore(change)}>
            <Undo2 className="ml-1 h-4 w-4" />{deleted ? "استعادة الجهاز" : "استعادة النسخة السابقة"}
          </Button> : <span className="text-xs text-muted-foreground">
            {deleted ? "سبق استعادة الجهاز" : change.action === "restore_device" ? "استُعيد مع حركاته" : change.current_data ? "النسخة السابقة مطابقة للحالية" : "استعد الجهاز المحذوف أولاً"}
          </span>}
        </div>
        <Comparison change={change} />
      </article>;
    })}
    <ChangeConfirmation prompt={prompt} busy={busy} onClose={() => setPrompt(null)} />
  </main>;
}
