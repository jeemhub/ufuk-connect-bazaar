import { StorageLink } from "@/components/site/StorageMedia";
import { Link } from "react-router-dom";
import { FilePenLine, History, Inbox, PackageMinus, PackagePlus, Pencil, Send, Trash2 } from "lucide-react";
import { exportWarehouseReport, maxTitleLength, type WarehouseReport } from "@/features/maintenance/warehouseReport";
import { ChangeConfirmation, type ChangePrompt } from "@/features/maintenance/ChangeConfirmation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ClipboardList, FileDown, MapPin, PackageCheck, Plus, Search, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dateLabel, eventLabel, eventLabels, isKnownEventType, isKnownStatus, locationLabel, locationLabels, statusLabel, statusLabels, type DeviceLocation, type KnownDeviceStatus, type KnownEventType, type MaintenanceDevice, type MaintenanceEvent } from "@/features/maintenance/model";
import { exportMaintenanceReport } from "@/features/maintenance/report";

type DeviceForm = { device_name: string; serial_number: string; owner_name: string; owner_phone: string; location: DeviceLocation; custom_location: string; status: KnownDeviceStatus; notes: string };
const unknownSerial = "غير معروف";
const blankDevice: DeviceForm = { device_name: "", serial_number: "", owner_name: "", owner_phone: "", location: "office", custom_location: "", status: "faulty", notes: "" };
type EventForm = { event_type: Exclude<KnownEventType, "received"> | "custom"; custom_event_type: string; location: DeviceLocation; custom_location: string; status: KnownDeviceStatus | "custom"; custom_status: string; note: string; occurred_at: string };
const localDateTime = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const locationOptions = Object.entries(locationLabels) as [DeviceLocation, string][];
const statusOptions = Object.entries(statusLabels) as [KnownDeviceStatus, string][];
const eventOptions = Object.entries(eventLabels).filter(([key]) => key !== "received") as [Exclude<KnownEventType, "received">, string][];

function errorText(error: { message: string } | null): string {
  if (!error) return "حدث خطأ غير متوقع";
  if (error.message.includes("maintenance_devices_serial_unique")) return "هذا الرقم التسلسلي مسجل مسبقاً";
  return error.message;
}

export default function Maintenance() {
  const [devices, setDevices] = useState<MaintenanceDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<MaintenanceDevice | null>(null);
  const [events, setEvents] = useState<MaintenanceEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [deviceDialog, setDeviceDialog] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deviceForm, setDeviceForm] = useState<DeviceForm>(blankDevice);
  const [previousSerial, setPreviousSerial] = useState("");
  const [eventDialog, setEventDialog] = useState(false);
  const [eventForm, setEventForm] = useState<EventForm>({ event_type: "transfer", custom_event_type: "", location: "office", custom_location: "", status: "faulty", custom_status: "", note: "", occurred_at: localDateTime() });
  const [saving, setSaving] = useState(false);
  const [prompt, setPrompt] = useState<ChangePrompt | null>(null);
  const [exporting, setExporting] = useState(false);
  const [reportDialog, setReportDialog] = useState(false);
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [includeTimeline, setIncludeTimeline] = useState(false);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    const all: MaintenanceDevice[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await supabase.from("maintenance_devices").select("*").order("received_at", { ascending: false }).range(start, start + 499);
      if (error) { toast.error(errorText(error)); break; }
      const batch = (data ?? []) as MaintenanceDevice[];
      all.push(...batch);
      if (batch.length < 500) break;
    }
    setDevices(all);
    setActive((current) => current ? all.find((device) => device.id === current.id) ?? null : null);
    setLoading(false);
  }, []);

  const loadEvents = useCallback(async (id: string) => {
    setLoadingEvents(true);
    const all: MaintenanceEvent[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await supabase.from("maintenance_events").select("*").eq("device_id", id).order("occurred_at", { ascending: true }).order("created_at", { ascending: true }).range(start, start + 499);
      if (error) { toast.error(errorText(error)); break; }
      const batch = (data ?? []) as MaintenanceEvent[];
      all.push(...batch);
      if (batch.length < 500) break;
    }
    setEvents(all);
    setLoadingEvents(false);
  }, []);

  useEffect(() => { document.title = "قسم الصيانة · لوحة التحكم"; void loadDevices(); }, [loadDevices]);
  const activeId = active?.id;
  useEffect(() => { if (activeId) void loadEvents(activeId); }, [activeId, loadEvents]);

  const filtered = useMemo(() => devices.filter((device) => {
    const term = query.trim().toLocaleLowerCase();
    const matches = !term || [device.device_name, device.serial_number, device.owner_name, device.owner_phone, device.notes, locationLabel(device.location, device.custom_location)].some((value) => value.toLocaleLowerCase().includes(term));
    return matches && (locationFilter === "all" || device.location === locationFilter) && (statusFilter === "all" || (statusFilter === "custom" ? !isKnownStatus(device.status) : device.status === statusFilter));
  }), [devices, query, locationFilter, statusFilter]);
  const stats = useMemo(() => ({ total: devices.length, faulty: devices.filter((d) => d.status === "faulty").length, repairing: devices.filter((d) => d.status === "in_repair").length, repaired: devices.filter((d) => d.status === "repaired" || d.status === "delivered").length }), [devices]);
  const selected = devices.filter((device) => selectedIds.has(device.id));

  const openCreate = () => { setPreviousSerial(""); setEditingId(null); setDeviceForm(blankDevice); setDeviceDialog(true); };
  const openEdit = (device: MaintenanceDevice) => {
    setPreviousSerial("");
    setEditingId(device.id);
    setDeviceForm({ device_name: device.device_name, serial_number: device.serial_number, owner_name: device.owner_name, owner_phone: device.owner_phone, location: device.location, custom_location: device.custom_location || "", status: isKnownStatus(device.status) ? device.status : "faulty", notes: device.notes });
    setDeviceDialog(true);
  };
  const requestSave = () => {
    if (![deviceForm.device_name, deviceForm.serial_number, deviceForm.owner_name, deviceForm.owner_phone].every((value) => value.trim())) return toast.error("أكمل اسم الجهاز والسيريل واسم صاحبه ورقم هاتفه");
    if (!editingId && deviceForm.location === "custom" && !deviceForm.custom_location.trim()) return toast.error("اكتب اسم الموقع المخصص");
    const original = devices.find((device) => device.id === editingId);
    if (!editingId) return void saveDevice();
    if (!original) return toast.error("حدّث الصفحة وراجع بيانات الجهاز");
    setPrompt({
      title: "حفظ تعديلات الجهاز؟",
      description: `ستُستبدل بيانات ${original.device_name} (سيريل ${original.serial_number}) بالبيانات الجديدة. يمكنك استعادة النسخة السابقة من سجل التغييرات ضمن آخر ١٠ عمليات.`,
      confirm: "حفظ التعديل",
      run: () => saveDevice(original),
    });
  };

  const saveDevice = async (original?: MaintenanceDevice) => {
    setSaving(true);
    const { error } = original
      ? await supabase.rpc("maintenance_apply_change", {
          _device_id: original.id, _action: "edit", _expected_updated_at: original.updated_at,
          _fields: {
            device_name: deviceForm.device_name, serial_number: deviceForm.serial_number,
            owner_name: deviceForm.owner_name, owner_phone: deviceForm.owner_phone, notes: deviceForm.notes,
          },
        })
      : await supabase.from("maintenance_devices").insert({ device_name: deviceForm.device_name.trim(), serial_number: deviceForm.serial_number.trim(), owner_name: deviceForm.owner_name.trim(), owner_phone: deviceForm.owner_phone.trim(), location: deviceForm.location, custom_location: deviceForm.location === "custom" ? deviceForm.custom_location.trim() : null, status: deviceForm.status, notes: deviceForm.notes });
    setSaving(false);
    if (error) { toast.error(errorText(error)); return; }
    setDeviceDialog(false);
    toast.success(editingId ? "تم تحديث بيانات الجهاز" : "تم تسجيل الجهاز وبدء الخط الزمني");
    await loadDevices();
  };

  const requestDelete = (device: MaintenanceDevice) => setPrompt({
    title: "حذف الجهاز من سجل الحركة؟",
    description: `سيتم حذف ${device.device_name} (سيريل ${device.serial_number}) وجميع حركاته. يمكن استعادته مع حركاته حتى يخرج الحذف من آخر ١٠ عمليات في القسم.`,
    confirm: "حذف",
    destructive: true,
    run: async () => {
      setSaving(true);
      try {
        const { error } = await supabase.rpc("maintenance_apply_change", {
          _device_id: device.id, _action: "delete", _expected_updated_at: device.updated_at,
        });
        if (error) { toast.error(errorText(error)); return; }
        setActive(null);
        setSelectedIds((previous) => {
          const next = new Set(previous);
          next.delete(device.id);
          return next;
        });
        toast.success("حُذف الجهاز. يمكنك استعادته من سجل التغييرات");
        await loadDevices();
      } finally { setSaving(false); }
    },
  });

  const deleteButton = (device: MaintenanceDevice) => (
    <Button size="sm" variant="outline" className="gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
      onClick={() => requestDelete(device)}><Trash2 className="h-4 w-4" />حذف الجهاز</Button>
  );

  const openEvent = (device: MaintenanceDevice) => {
    setActive(device);
    setEventForm({ event_type: "transfer", custom_event_type: "", location: device.location, custom_location: device.custom_location || "", status: isKnownStatus(device.status) ? device.status : "custom", custom_status: isKnownStatus(device.status) ? "" : device.status, note: "", occurred_at: localDateTime() });
    setEventDialog(true);
  };
  const saveEvent = async () => {
    if (!active) return;
    const nextEventType = eventForm.event_type === "custom" ? eventForm.custom_event_type.trim() : eventForm.event_type;
    const nextStatus = eventForm.status === "custom" ? eventForm.custom_status.trim() : eventForm.status;
    if (eventForm.event_type === "custom" && (!nextEventType || nextEventType.length > 100 || isKnownEventType(nextEventType))) return toast.error("اكتب نوع حدث مخصص لا يتجاوز 100 حرف، أو اختر النوع الجاهز من القائمة");
    if (eventForm.location === "custom" && !eventForm.custom_location.trim()) return toast.error("اكتب اسم الموقع المخصص");
    if (eventForm.status === "custom" && (!nextStatus || nextStatus.length > 100)) return toast.error("اكتب حالة مخصصة لا تتجاوز 100 حرف");
    if (nextStatus === "delivered" && eventForm.location !== "customer") return toast.error("الجهاز المسلم يجب أن يكون موقعه عند الزبون");
    if (nextEventType === "delivered" && (eventForm.location !== "customer" || nextStatus !== "delivered")) return toast.error("عند التسليم يجب أن يكون الموقع الزبون والحالة تم التسليم");
    const enteredTime = new Date(eventForm.occurred_at);
    const occurredAt = Date.now() - enteredTime.getTime() < 60_000 ? new Date() : enteredTime;
    if (Number.isNaN(occurredAt.getTime()) || occurredAt < new Date(active.received_at) || occurredAt > new Date()) return toast.error("تاريخ الحدث يجب أن يكون بين تاريخ الاستلام والآن");
    setSaving(true);
    const { error } = await supabase.rpc("maintenance_record_event", { _device_id: active.id, _event_type: nextEventType, _location: eventForm.location, _custom_location: eventForm.location === "custom" ? eventForm.custom_location.trim() : null, _status: nextStatus, _note: eventForm.note, _occurred_at: occurredAt.toISOString() });
    setSaving(false);
    if (error) return toast.error(errorText(error));
    setEventDialog(false);
    toast.success("أضيف الحدث إلى الخط الزمني");
    setActive((current) => current ? { ...current, location: eventForm.location, custom_location: eventForm.location === "custom" ? eventForm.custom_location.trim() : null, status: nextStatus } : null);
    await Promise.all([loadDevices(), loadEvents(active.id)]);
  };

  const toggleSelected = (id: string) => setSelectedIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const exportWarehouse = async (report: WarehouseReport) => {
    setExporting(true);
    try {
      await exportWarehouseReport(selected, report);
      setCustomTitle(null);
      toast.success("تم إنشاء تقرير المواد");
    } catch (error) {
      toast.error((error as Error).message || "تعذر إنشاء تقرير المواد");
    } finally { setExporting(false); }
  };

  const exportSelected = async () => {
    setExporting(true);
    try {
      const reportDevices = [...selected];
      const reportEvents: MaintenanceEvent[] = [];
      if (includeTimeline) {
        for (let offset = 0; offset < reportDevices.length; offset += 50) {
          const ids = reportDevices.slice(offset, offset + 50).map((device) => device.id);
          for (let start = 0; ; start += 500) {
            const { data, error } = await supabase.from("maintenance_events").select("*").in("device_id", ids).order("occurred_at", { ascending: true }).order("created_at", { ascending: true }).range(start, start + 499);
            if (error) throw new Error(errorText(error));
            const batch = (data ?? []) as MaintenanceEvent[];
            reportEvents.push(...batch);
            if (batch.length < 500) break;
          }
        }
      }
      await exportMaintenanceReport(reportDevices, { includeTimeline, events: reportEvents });
      setReportDialog(false);
      toast.success("تم إنشاء تقرير PDF");
    }
    catch (error) { toast.error((error as Error).message || "تعذر إنشاء التقرير"); }
    finally { setExporting(false); }
  };

  return <div dir="rtl" className="mx-auto max-w-[1500px] space-y-6">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Wrench className="h-4 w-4" /> إدارة الأجهزة وحركتها</div><h1 className="text-3xl font-extrabold tracking-tight">قسم الصيانة</h1><p className="mt-2 text-sm text-muted-foreground">تابع الجهاز من لحظة استلامه حتى إتمام الصيانة وتسليمه للزبون.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline"><Link to="/admin/maintenance/changes"><History className="ml-2 h-4 w-4" />سجل التغييرات</Link></Button>
        <Button variant="outline" onClick={() => setReportDialog(true)} disabled={!selected.length || exporting} className="gap-2"><FileDown className="h-4 w-4" /> {exporting ? "جارٍ إعداد التقرير..." : `تقرير PDF (${selected.length})`}</Button><Button onClick={openCreate} className="gap-2 bg-gradient-brand"><Plus className="h-4 w-4" /> إضافة جهاز</Button></div>
    </header>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        { title: "إجمالي الأجهزة", value: stats.total, icon: ClipboardList, color: "text-sky-700", bg: "bg-sky-50" },
        { title: "أجهزة عاطلة", value: stats.faulty, icon: Wrench, color: "text-rose-700", bg: "bg-rose-50" },
        { title: "قيد الصيانة", value: stats.repairing, icon: ArrowLeftRight, color: "text-amber-700", bg: "bg-amber-50" },
        { title: "تم إصلاحها", value: stats.repaired, icon: PackageCheck, color: "text-emerald-700", bg: "bg-emerald-50" },
      ].map(({ title, value, icon: Icon, color, bg }) => <div key={title} className="surface-card flex items-center gap-4 p-5"><div className={`rounded-xl p-3 ${bg} ${color}`}><Icon className="h-5 w-5" /></div><div><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div></div>)}
    </div>

    <section className="surface-card space-y-4 p-4 sm:p-5" aria-label="بحث وتصفية الأجهزة">
      {selected.length > 0 && <div className="grid grid-cols-2 items-center gap-2 border-b pb-4 sm:flex sm:flex-wrap [&>button]:max-sm:px-2">
        <span className="col-span-2 ml-auto w-full text-sm font-semibold xl:w-auto">المواد المحددة للتقرير ({selected.length})</span>
        <Button onClick={() => exportWarehouse("in")} disabled={exporting} className="gap-2">
          <PackagePlus className="h-4 w-4" />تقرير إدخال
        </Button>
        <Button variant="outline" onClick={() => exportWarehouse("out")} disabled={exporting} className="gap-2">
          <PackageMinus className="h-4 w-4" />تقرير إخراج
        </Button>
        <Button variant="outline" onClick={() => exportWarehouse("sent")} disabled={exporting} className="gap-2">
          <Send className="h-4 w-4" />تقرير إرسال
        </Button>
        <Button variant="outline" onClick={() => exportWarehouse("received")} disabled={exporting} className="gap-2">
          <Inbox className="h-4 w-4" />تقرير استلام
        </Button>
        <Button variant="outline" onClick={() => setCustomTitle("")} disabled={exporting} className="col-span-2 gap-2">
          <FilePenLine className="h-4 w-4" />تقرير مخصص
        </Button>
      </div>}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px]">
        <div className="relative"><Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم الجهاز أو السيريل أو صاحبه أو رقم الهاتف" aria-label="البحث عن جهاز" className="h-11 pr-10" /></div>
        <Select value={locationFilter} onValueChange={setLocationFilter}><SelectTrigger aria-label="تصفية حسب الموقع" className="h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">جميع المواقع</SelectItem>{locationOptions.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger aria-label="تصفية حسب الحالة" className="h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">جميع الحالات</SelectItem>{statusOptions.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}<SelectItem value="custom">حالة مخصصة</SelectItem></SelectContent></Select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>النتائج: {filtered.length} جهاز · المحدد للتقرير: {selected.length}</span><div className="flex gap-3"><button type="button" className="font-semibold text-primary hover:underline" onClick={() => setSelectedIds(new Set(filtered.map((d) => d.id)))}>تحديد النتائج</button><button type="button" className="font-semibold hover:underline" onClick={() => setSelectedIds(new Set())}>إلغاء التحديد</button></div></div>
    </section>

    {loading ? <div className="surface-card p-12 text-center text-muted-foreground">جارٍ تحميل الأجهزة...</div> : !filtered.length ? <div className="surface-card p-12 text-center"><Wrench className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-semibold">لا توجد أجهزة تطابق البحث</p><p className="mt-1 text-sm text-muted-foreground">أضف جهازاً جديداً أو غيّر الفلاتر.</p></div> : <div className="grid gap-3 xl:grid-cols-2">
      {filtered.map((device) => <article key={device.id} className={`surface-card p-4 transition-colors sm:p-5 ${selectedIds.has(device.id) ? "ring-2 ring-primary/50" : "hover:border-primary/40"}`}>
        <div className="flex items-start gap-3"><Checkbox checked={selectedIds.has(device.id)} onCheckedChange={() => toggleSelected(device.id)} aria-label={`تحديد ${device.device_name} للتقرير`} className="mt-1" /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-bold leading-relaxed">{device.device_name}</h2><p dir="ltr" className="mt-0.5 text-right font-mono text-xs text-muted-foreground">{device.serial_number}</p></div><Badge variant="outline" className={device.status === "faulty" ? "border-rose-200 bg-rose-50 text-rose-700" : device.status === "in_repair" ? "border-amber-200 bg-amber-50 text-amber-700" : !isKnownStatus(device.status) ? "border-sky-200 bg-sky-50 text-sky-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}>{statusLabel(device.status)}</Badge></div>
          <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2"><p><span className="text-muted-foreground">صاحب الجهاز: </span><strong>{device.owner_name}</strong></p><StorageLink href={`tel:${device.owner_phone}`} className="text-primary hover:underline" dir="ltr">{device.owner_phone}</StorageLink><p className="flex items-center gap-1"><MapPin className="h-4 w-4 text-muted-foreground" />{locationLabel(device.location, device.custom_location)}</p><p className="text-xs text-muted-foreground">استلام: {dateLabel(device.received_at)}</p></div>
          <div className="mt-4 flex flex-wrap gap-2 border-t pt-3"><Button size="sm" variant="outline" onClick={() => setActive(device)}>عرض الخط الزمني</Button><Button size="sm" variant="outline" onClick={() => openEvent(device)}>تسجيل حركة</Button>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => openEdit(device)}><Pencil className="h-4 w-4" />تعديل البيانات</Button>
            {deleteButton(device)}
          </div>
        </div></div>
      </article>)}
    </div>}

    <Dialog open={customTitle !== null} onOpenChange={(open) => { if (!open && !exporting) setCustomTitle(null); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-md">
        <DialogHeader className="pr-6 text-right sm:text-right">
          <DialogTitle>تقرير مخصص</DialogTitle>
          <DialogDescription>سيظهر العنوان أعلى كل صفحة من تقرير المواد المحددة ({selected.length}).</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={(event) => {
          event.preventDefault();
          if (customTitle?.trim() && selected.length && !exporting) void exportWarehouse({ customTitle });
        }}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="materials-title">عنوان التقرير</Label>
              <span dir="ltr" className="text-xs tabular-nums text-muted-foreground">{customTitle?.length ?? 0} / {maxTitleLength}</span>
            </div>
            <Textarea id="materials-title" lang="ar" dir="auto" rows={4} className="resize-none text-base" required maxLength={maxTitleLength} disabled={exporting}
              placeholder="مثلاً، مواد مرسلة إلى فرع بغداد" value={customTitle ?? ""}
              onChange={(event) => setCustomTitle(event.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setCustomTitle(null)} disabled={exporting}>إلغاء</Button>
            <Button type="submit" disabled={exporting || !customTitle?.trim() || !selected.length} className="gap-2">
              <FileDown className="h-4 w-4" />{exporting ? "جارٍ إعداد التقرير..." : "تنزيل التقرير PDF"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <Dialog open={reportDialog} onOpenChange={(open) => { if (!exporting) setReportDialog(open); }}><DialogContent dir="rtl" className="sm:max-w-md"><DialogHeader><DialogTitle>إعداد تقرير الصيانة</DialogTitle><DialogDescription>سيشمل التقرير {selected.length} جهاز من الأجهزة المحددة.</DialogDescription></DialogHeader>
      <div className="flex items-center justify-between gap-4 rounded-xl border bg-secondary/30 p-4"><div className="space-y-1"><Label htmlFor="report-timeline" className="cursor-pointer font-semibold">تضمين الخط الزمني</Label><p className="text-xs leading-relaxed text-muted-foreground">إضافة تواريخ الاستلام وحركات النقل والصيانة والتسليم لكل جهاز.</p></div><Switch id="report-timeline" checked={includeTimeline} onCheckedChange={setIncludeTimeline} disabled={exporting} aria-label="تضمين الخط الزمني في تقرير PDF" /></div>
      <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setReportDialog(false)} disabled={exporting}>إلغاء</Button><Button onClick={exportSelected} disabled={exporting || !selected.length} className="gap-2"><FileDown className="h-4 w-4" />{exporting ? "جارٍ إعداد التقرير..." : "تنزيل التقرير PDF"}</Button></DialogFooter>
    </DialogContent></Dialog>

    <Dialog open={deviceDialog} onOpenChange={setDeviceDialog}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{editingId ? "تعديل بيانات الجهاز" : "إضافة جهاز جديد"}</DialogTitle><DialogDescription>{editingId ? "تعديل بيانات التعريف والاتصال. غيّر الموقع والحالة عبر تسجيل حركة ليبقى الخط الزمني صحيحاً." : "يُسجل الاستلام تلقائياً كنقطة أولى في الخط الزمني."}</DialogDescription></DialogHeader>
+      <div className="grid gap-4 py-2 sm:grid-cols-2"><Field label="اسم الجهاز" value={deviceForm.device_name} onChange={(value) => setDeviceForm((f) => ({ ...f, device_name: value }))} />
        <div className="space-y-1.5">
          <Label htmlFor="maintenance-serial">الرقم التسلسلي</Label>
          <Input id="maintenance-serial" disabled={deviceForm.serial_number === unknownSerial}
            value={deviceForm.serial_number} maxLength={200}
            onChange={(event) => setDeviceForm((form) => ({ ...form, serial_number: event.target.value }))} />
          <div className="flex items-center gap-2 pt-1">
            <Checkbox id="serial-unknown" checked={deviceForm.serial_number === unknownSerial}
              onCheckedChange={(checked) => {
                if (checked) setPreviousSerial(deviceForm.serial_number);
                setDeviceForm((form) => ({ ...form, serial_number: checked ? unknownSerial : previousSerial }));
              }} />
            <Label htmlFor="serial-unknown" className="cursor-pointer">السيريل غير معروف</Label>
          </div>
        </div>
        <Field label="صاحب الجهاز" value={deviceForm.owner_name} onChange={(value) => setDeviceForm((f) => ({ ...f, owner_name: value }))} /><Field label="رقم الهاتف" value={deviceForm.owner_phone} onChange={(value) => setDeviceForm((f) => ({ ...f, owner_phone: value }))} />
        {!editingId && <><div className="space-y-1.5"><Label>موقع الاستلام</Label><Select value={deviceForm.location} onValueChange={(value: DeviceLocation) => setDeviceForm((f) => ({ ...f, location: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{locationOptions.filter(([key]) => key !== "customer").map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1.5"><Label>حالة الجهاز</Label><Select value={deviceForm.status} onValueChange={(value: KnownDeviceStatus) => setDeviceForm((f) => ({ ...f, status: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{statusOptions.filter(([key]) => key !== "delivered").map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>{deviceForm.location === "custom" && <Field label="اسم الموقع المخصص" value={deviceForm.custom_location} onChange={(value) => setDeviceForm((f) => ({ ...f, custom_location: value }))} />}</>}
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="device-notes">ملاحظات الجهاز</Label><Textarea id="device-notes" value={deviceForm.notes} onChange={(event) => setDeviceForm((f) => ({ ...f, notes: event.target.value }))} rows={3} /></div></div>
      <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setDeviceDialog(false)}>إلغاء</Button><Button onClick={requestSave} disabled={saving}>{saving ? "جارٍ الحفظ..." : editingId ? "حفظ التعديل" : "إضافة الجهاز"}</Button></DialogFooter>
    </DialogContent></Dialog>

    <Dialog open={!!active && !eventDialog && !deviceDialog} onOpenChange={(open) => { if (!open) setActive(null); }}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{active?.device_name}</DialogTitle><DialogDescription>الرقم التسلسلي: {active?.serial_number}</DialogDescription></DialogHeader>
      {active && <><div className="grid gap-2 rounded-xl bg-secondary/50 p-4 text-sm sm:grid-cols-2"><p>المالك: <strong>{active.owner_name}</strong></p><p>الهاتف: <strong dir="ltr">{active.owner_phone}</strong></p><p>الموقع الحالي: <strong>{locationLabel(active.location, active.custom_location)}</strong></p><p>الحالة: <strong>{statusLabel(active.status)}</strong></p>{active.notes && <p className="sm:col-span-2">ملاحظات: {active.notes}</p>}</div>
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => openEvent(active)}><Plus className="ml-1 h-4 w-4" />تسجيل حركة</Button><Button size="sm" variant="outline" onClick={() => openEdit(active)}>تعديل البيانات</Button>{deleteButton(active)}</div>
        <div><h3 className="mb-3 font-bold">الخط الزمني</h3>{loadingEvents ? <p className="text-sm text-muted-foreground">جارٍ تحميل الأحداث...</p> : events.length ? <div aria-label="الخط الزمني لحركة الجهاز">{events.map((event) => <div key={event.id} className="relative border-r-2 border-primary/25 pb-5 pr-6 last:border-transparent last:pb-0"><span className="absolute -right-[7px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary" /><div className="flex flex-wrap items-start justify-between gap-1"><strong className="text-sm">{eventLabel(event.event_type)} · {locationLabel(event.location, event.custom_location)}</strong><time className="text-xs text-muted-foreground">{dateLabel(event.occurred_at)}</time></div><p className="mt-1 text-xs text-muted-foreground">الحالة: {statusLabel(event.status)}</p>{event.note && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-secondary/50 p-2 text-sm">{event.note}</p>}</div>)}</div> : <p className="text-sm text-muted-foreground">لا توجد أحداث مسجلة.</p>}</div>
      </>}
    </DialogContent></Dialog>

    <Dialog open={eventDialog} onOpenChange={setEventDialog}><DialogContent dir="rtl" className="sm:max-w-lg"><DialogHeader><DialogTitle>تسجيل حركة الجهاز</DialogTitle><DialogDescription>سيظهر هذا الحدث بتاريخ ووقت محددين في الخط الزمني للجهاز.</DialogDescription></DialogHeader>
      <div className="grid gap-4 py-2 sm:grid-cols-2"><div className="space-y-1.5"><Label>نوع الحدث</Label><Select value={eventForm.event_type} onValueChange={(value: EventForm["event_type"]) => setEventForm((f) => ({ ...f, event_type: value, ...(value === "delivered" ? { location: "customer", status: "delivered" } : {}) }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{eventOptions.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}<SelectItem value="custom">مخصص</SelectItem></SelectContent></Select></div><div className="space-y-1.5"><Label htmlFor="event-date">التاريخ والوقت</Label><Input id="event-date" type="datetime-local" value={eventForm.occurred_at} max={localDateTime()} onChange={(event) => setEventForm((f) => ({ ...f, occurred_at: event.target.value }))} /></div>{eventForm.event_type === "custom" && <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="event-custom-type">اكتب نوع الحدث</Label><Input id="event-custom-type" value={eventForm.custom_event_type} maxLength={100} onChange={(event) => setEventForm((f) => ({ ...f, custom_event_type: event.target.value }))} placeholder="مثلاً: إرسال إلى الوكيل" /></div>}<div className="space-y-1.5"><Label>الموقع بعد الحدث</Label><Select value={eventForm.location} onValueChange={(value: DeviceLocation) => setEventForm((f) => ({ ...f, location: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{locationOptions.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1.5"><Label>الحالة بعد الحدث</Label><Select value={eventForm.status} onValueChange={(value: EventForm["status"]) => setEventForm((f) => ({ ...f, status: value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{statusOptions.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}<SelectItem value="custom">مخصص</SelectItem></SelectContent></Select></div>{eventForm.location === "custom" && <div className="sm:col-span-2"><Field label="اسم الموقع المخصص" value={eventForm.custom_location} onChange={(value) => setEventForm((f) => ({ ...f, custom_location: value }))} /></div>}{eventForm.status === "custom" && <div className="sm:col-span-2"><Label htmlFor="event-custom-status">اكتب الحالة بعد الحدث</Label><Input id="event-custom-status" value={eventForm.custom_status} maxLength={100} onChange={(event) => setEventForm((f) => ({ ...f, custom_status: event.target.value }))} placeholder="مثلاً: بانتظار قطعة غيار" /></div>}<div className="space-y-1.5 sm:col-span-2"><Label htmlFor="event-note">تفاصيل الحركة أو الصيانة</Label><Textarea id="event-note" value={eventForm.note} maxLength={2000} onChange={(event) => setEventForm((f) => ({ ...f, note: event.target.value }))} rows={3} placeholder="مثلاً: أُرسل إلى بغداد للصيانة / استلمناه بعد الإصلاح" /></div></div>
      <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setEventDialog(false)}>إلغاء</Button><Button onClick={saveEvent} disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ الحدث"}</Button></DialogFooter>
    </DialogContent></Dialog>
    <ChangeConfirmation prompt={prompt} busy={saving} onClose={() => setPrompt(null)} />
  </div>;
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = `maintenance-${label.replace(/\s+/g, "-")}`;
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}
