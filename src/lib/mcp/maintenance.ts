import { defineTool, ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { jsonResult, notFound } from "./admin";
import { supabaseForUser } from "./supabase";

const read = { readOnlyHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const change = { ...write, destructiveHint: true };
const id = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const timestamp = z.string().datetime({ offset: true });
const version = timestamp.describe("Exact updated_at from the device you reviewed. Never round or substitute the current time.");
const location = z.enum(["office", "warehouse", "baghdad", "custom", "customer"]);
const status = text(100).describe("faulty, in_repair, repaired, delivered, or the exact custom status.");
const position = { location, custom_location: text(100).optional(), status };
const contact = {
  device_name: text(200), serial_number: text(200).describe("Keep leading zeros. Use غير معروف only for an explicitly unknown serial."),
  owner_name: text(200), owner_phone: text(50), notes: z.string().max(10000).optional(),
};
const paging = { offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional() };
const fields = "id,device_name,serial_number,owner_name,owner_phone,location,custom_location,status,notes,received_at,updated_at";
const eventFields = "id,device_id,event_type,location,custom_location,status,note,occurred_at,created_at";

function check(error: { message: string } | null) {
  if (error) throw new ToolError(error.message.includes("maintenance_devices_serial_unique")
    ? "هذا الرقم التسلسلي مسجل مسبقاً" : error.message);
}

async function maintenance(ctx: ToolContext) {
  if (!ctx.isAuthenticated() || !ctx.getUserId()) throw new ToolError("Sign in to UFUK first");
  const db = supabaseForUser(ctx);
  const { data, error } = await db.rpc("can_manage_maintenance", { _user_id: ctx.getUserId() });
  check(error);
  if (data !== true) throw new ToolError("لا تملك صلاحية إدارة الصيانة");
  return db;
}

type Database = Awaited<ReturnType<typeof maintenance>>;
async function getDevice(db: Database, deviceId: string) {
  const { data, error } = await db.from("maintenance_devices").select(fields).eq("id", deviceId).maybeSingle();
  check(error);
  if (!data) notFound("device", deviceId);
  return data;
}

function customLocation(input: { location: string; custom_location?: string; status: string }) {
  if (input.status === "delivered" && input.location !== "customer") throw new ToolError("الجهاز المسلم يجب أن يكون عند الزبون");
  if ((input.location === "custom") !== Boolean(input.custom_location)) throw new ToolError("Only custom locations require a custom_location name");
  return input.custom_location ?? null;
}

const list = defineTool({
  name: "list_maintenance_devices", title: "بحث أجهزة الصيانة",
  description: "Search by device, serial, owner, phone, custom location or notes. Optional location and status are exact filters. Returns total and a page of matching devices.",
  annotations: read,
  inputSchema: { query: text(200).optional(), location: location.optional(), status: status.optional(), ...paging },
  handler: async ({ query, location, status, offset = 0, limit = 25 }, ctx) => {
    const db = await maintenance(ctx);
    let q = db.from("maintenance_devices").select(fields, { count: "exact" });
    if (location) q = q.eq("location", location);
    if (status) q = q.eq("status", status);
    if (query) {
      // Keep search terms inside quoted PostgREST values.
      const literal = query.replace(/[\\%_]/g, "\\$&").replace(/["\\]/g, "\\$&");
      const keys = ["device_name", "serial_number", "owner_name", "owner_phone", "custom_location", "notes"];
      q = q.or(keys.map((k) => k + '.ilike."%' + literal + '%"').join(","));
    }
    const { data, count, error } = await q.order("received_at", { ascending: false }).order("id").range(offset, offset + limit - 1);
    check(error);
    return jsonResult("أجهزة الصيانة", { total: count, offset, devices: data });
  },
});

const summary = defineTool({
  name: "maintenance_summary", title: "إحصائيات الصيانة",
  description: "Count devices by location and status without returning customer details. Optionally filter by location.",
  annotations: read, inputSchema: { location: location.optional() },
  handler: async ({ location }, ctx) => {
    const db = await maintenance(ctx);
    const byStatus: Record<string, number> = Object.create(null);
    const byLocation: Record<string, number> = Object.create(null);
    let total = 0;
    for (;;) {
      let q = db.from("maintenance_devices").select("location,status").order("id");
      if (location) q = q.eq("location", location);
      const { data, error } = await q.range(total, total + 499);
      check(error);
      if (!data?.length) break;
      for (const row of data) {
        byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
        byLocation[row.location] = (byLocation[row.location] ?? 0) + 1;
      }
      total += data.length;
      if (data.length < 500) break;
    }
    return jsonResult("إحصائيات الصيانة", { total, byStatus, byLocation });
  },
});

const timeline = defineTool({
  name: "get_maintenance_device", title: "الجهاز والخط الزمني",
  description: "Read one device and its event history, in chronological order. Use offset to read subsequent events.",
  annotations: read, inputSchema: { device_id: id, ...paging },
  handler: async ({ device_id, offset = 0, limit = 50 }, ctx) => {
    const db = await maintenance(ctx);
    const device = await getDevice(db, device_id);
    const { data, count, error } = await db.from("maintenance_events").select(eventFields, { count: "exact" })
      .eq("device_id", device_id).order("occurred_at").order("created_at").order("id").range(offset, offset + limit - 1);
    check(error);
    return jsonResult("بيانات الجهاز وحركاته", { device, events: data, totalEvents: count, offset });
  },
});

const receive = defineTool({
  name: "create_maintenance_device", title: "استلام جهاز صيانة",
  description: "Register one new device. The site automatically records receipt. Do not use for report exports or retry blindly.",
  annotations: write, inputSchema: { ...contact, ...position },
  handler: async (input, ctx) => {
    const db = await maintenance(ctx);
    const { data, error } = await db.from("maintenance_devices")
      .insert({ ...input, custom_location: customLocation(input), notes: input.notes ?? "" }).select(fields).single();
    check(error);
    return jsonResult("تم تسجيل الجهاز", { device: data });
  },
});

const record = defineTool({
  name: "record_maintenance_event", title: "تسجيل حركة جهاز",
  description: "Append a transfer, returned, repair, delivered, note or custom event. Include the resulting location and status, even for notes. Defaults to now. Never use for a PDF.",
  annotations: write, inputSchema: {
    device_id: id, event_type: text(100), ...position, note: z.string().max(2000).optional(), occurred_at: timestamp.optional(),
  },
  handler: async (input, ctx) => {
    const db = await maintenance(ctx);
    if (input.event_type === "received") throw new ToolError("يتم الاستلام تلقائياً عند إضافة الجهاز");
    if (input.event_type === "delivered" && input.status !== "delivered") throw new ToolError("اختر حالة التسليم");
    const { data, error } = await db.rpc("maintenance_record_event", {
      _device_id: input.device_id, _event_type: input.event_type, _location: input.location,
      _custom_location: customLocation(input), _status: input.status, _note: input.note ?? "",
      _occurred_at: input.occurred_at ?? new Date().toISOString(),
    });
    check(error);
    return jsonResult("تم تسجيل الحركة", { event_id: data });
  },
});

const edit = defineTool({
  name: "update_maintenance_device", title: "تعديل بيانات جهاز",
  description: "Edit only supplied fields through the site's reversible change log. Use record_maintenance_event for location or status.",
  annotations: change, inputSchema: {
    device_id: id, expected_updated_at: version, device_name: contact.device_name.optional(),
    serial_number: contact.serial_number.optional(), owner_name: contact.owner_name.optional(),
    owner_phone: contact.owner_phone.optional(), notes: contact.notes,
  },
  handler: async ({ device_id, expected_updated_at, ...patch }, ctx) => {
    const db = await maintenance(ctx);
    if (!Object.keys(patch).length) throw new ToolError("Provide a changed field");
    const current = await getDevice(db, device_id);
    const { device_name, serial_number, owner_name, owner_phone, notes } = current;
    const { error } = await db.rpc("maintenance_apply_change", {
      _device_id: device_id, _action: "edit", _expected_updated_at: expected_updated_at,
      _fields: { device_name, serial_number, owner_name, owner_phone, notes, ...patch },
    });
    check(error);
    return jsonResult("تم تعديل بيانات الجهاز", { device_id });
  },
});

const remove = defineTool({
  name: "delete_maintenance_device", title: "حذف جهاز وحركاته",
  description: "Delete one device and its timeline only after explicit user confirmation. Restorable only while in the last 10 changes.",
  annotations: change, inputSchema: { device_id: id, expected_updated_at: version, confirm_delete: z.literal(true) },
  handler: async ({ device_id, expected_updated_at }, ctx) => {
    const db = await maintenance(ctx);
    const { error } = await db.rpc("maintenance_apply_change", {
      _device_id: device_id, _action: "delete", _expected_updated_at: expected_updated_at,
    });
    check(error);
    return jsonResult("تم حذف الجهاز وحركاته", { device_id });
  },
});

const history = defineTool({
  name: "list_maintenance_changes", title: "سجل تغييرات الصيانة",
  description: "Show the last 10 changes and current device versions for restoration.",
  annotations: read, inputSchema: {},
  handler: async (_, ctx) => {
    const db = await maintenance(ctx);
    const { data, error } = await db.rpc("maintenance_list_changes");
    check(error);
    return jsonResult("سجل تغييرات الصيانة", { changes: data });
  },
});

const restore = defineTool({
  name: "restore_maintenance_change", title: "استعادة نسخة من سجل الصيانة",
  description: "Restore an edited device or a deleted device with its timeline from the last 10 changes. Use current_data.updated_at or null if deleted.",
  annotations: change, inputSchema: {
    device_id: id, change_id: z.number().int().positive().safe(), expected_updated_at: version.nullable(),
  },
  handler: async ({ device_id, change_id, expected_updated_at }, ctx) => {
    const db = await maintenance(ctx);
    const { error } = await db.rpc("maintenance_apply_change", {
      _device_id: device_id, _action: "restore", _expected_updated_at: expected_updated_at, _change_id: change_id,
    });
    check(error);
    return jsonResult("تمت الاستعادة", { device_id, change_id });
  },
});

export const reportIds = z.array(id).min(1).max(100);
export async function reportData(ctx: ToolContext, ids: string[], includeTimeline: boolean) {
  if (new Set(ids).size !== ids.length) throw new ToolError("Duplicate device ids");
  const db = await maintenance(ctx);
  const { data, error } = await db.from("maintenance_devices").select(fields).in("id", ids);
  check(error);
  const devices = ids.map((key) => data?.find((row) => row.id === key) ?? notFound("device", key));
  const events = [];
  if (includeTimeline) {
    for (let start = 0; ; start += 500) {
      const batch = await db.from("maintenance_events").select(eventFields).in("device_id", ids)
        .order("occurred_at").order("created_at").order("id").range(start, start + 499);
      check(batch.error);
      events.push(...(batch.data ?? []));
      if (!batch.data || batch.data.length < 500) break;
    }
  }
  return { devices, events };
}

const report = defineTool({
  name: "get_maintenance_report_data", title: "بيانات تقرير الصيانة",
  description: "Read the selected devices in order, optionally with their timelines. No movement is recorded.",
  annotations: read, inputSchema: { device_ids: reportIds, include_timeline: z.boolean().optional() },
  handler: async ({ device_ids, include_timeline }, ctx) =>
    jsonResult("مواد التقرير", await reportData(ctx, device_ids, include_timeline ?? false)),
});

export const maintenanceTools = [list, summary, timeline, receive, record, edit, remove, history, restore, report];
