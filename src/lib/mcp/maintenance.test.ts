import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { maintenanceTools } from "./maintenance";

const db = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), insert: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn(),
  single: vi.fn(), maybeSingle: vi.fn(), order: vi.fn(), range: vi.fn(), or: vi.fn(),
}));
vi.mock("./supabase", () => ({ supabaseForUser: () => db }));

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const version = "2026-12-23T08:01:19.012345+00:00";
const ctx = { getUserId: () => id, isAuthenticated: () => true } as ToolContext;
const fields = { device_name: "جهاز", serial_number: "001", owner_name: "اسم", owner_phone: "0700", notes: "قديم" };
const device = { ...fields, id, status: "faulty", location: "office", updated_at: version };
const edit = { device_id: id, expected_updated_at: version };
const event = { device_id: id, location: "baghdad", status: "faulty", event_type: "transfer" };
async function call(name: string, args: object) {
  const tool = maintenanceTools.find(t => t.name === name)!;
  const input = z.object(tool.inputSchema).strict().parse(args);
  return (tool.handler as (a: object, c: ToolContext) => Promise<{ structuredContent: unknown }>)(input, ctx);
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const method of [db.from, db.select, db.insert, db.eq, db.or, db.order]) method.mockReturnValue(db);
  db.rpc.mockResolvedValue({ data: true });
  db.maybeSingle.mockResolvedValue({ data: device });
  db.single.mockResolvedValue({ data: device });
  db.range.mockResolvedValue({ data: [device], count: 1 });
});

describe("UFUK maintenance tools", () => {
  it("denies all tools before reading any table or changing data if access is missing", async () => {
    db.rpc.mockResolvedValue({ data: false });
    for (const tool of maintenanceTools) {
      await expect(tool.handler({ device_ids: [id] } as never, ctx)).rejects.toThrow("صلاحية");
    }
    expect(db.from).not.toHaveBeenCalled();
    expect(db.rpc.mock.calls.every(([fn]) => fn === "can_manage_maintenance")).toBe(true);
  });
  it("keeps the site filters and bounds each page", async () => {
    await call("list_maintenance_devices", { location: "baghdad", status: "faulty", query: "ABC, DEF", offset: 5, limit: 6 });
    expect(db.eq).toHaveBeenCalledWith("location", "baghdad");
    expect(db.eq).toHaveBeenCalledWith("status", "faulty");
    expect(db.or).toHaveBeenCalledWith(expect.stringContaining('device_name.ilike."%ABC, DEF%"'));
    expect(db.range).toHaveBeenCalledWith(5, 10);
  });
  it("counts only status and location", async () => {
    const r = await call("maintenance_summary", {});
    expect(r.structuredContent).toEqual({ total: 1, byLocation: { office: 1 }, byStatus: { faulty: 1 } });
    expect(db.select).toHaveBeenCalledWith("location,status");
  });
  it("accepts an unknown serial and lets the database record receipt once", async () => {
    await call("create_maintenance_device", { ...fields, serial_number: "غير معروف", status: "faulty", location: "office" });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ serial_number: "غير معروف", custom_location: null }));
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("preserves unchanged fields and original version when editing", async () => {
    await call("update_maintenance_device", { ...edit, notes: "جديد" });
    expect(db.rpc).toHaveBeenLastCalledWith("maintenance_apply_change", {
      _device_id: id, _action: "edit", _expected_updated_at: version, _fields: { ...fields, notes: "جديد" },
    });
  });
  it("rejects invalid events, especially incomplete delivery", async () => {
    for (const patch of [{ event_type: "received" }, { event_type: "delivered" }, { status: "delivered" }, { location: "custom" }])
      await expect(call("record_maintenance_event", { ...event, ...patch })).rejects.toThrow();
    expect(db.rpc.mock.calls.every(([fn]) => fn === "can_manage_maintenance")).toBe(true);
  });
  it("uses the event RPC instead of changing device fields directly", async () => {
    await call("record_maintenance_event", { ...event, occurred_at: version, note: "فحص" });
    expect(db.rpc).toHaveBeenLastCalledWith("maintenance_record_event", {
      _device_id: id, _location: "baghdad", _event_type: "transfer", _status: "faulty", _note: "فحص",
      _occurred_at: version, _custom_location: null,
    });
  });
  it("requires a confirmed deletion and a version, and propagates stale-record errors", async () => {
    await expect(call("delete_maintenance_device", edit)).rejects.toThrow();
    await expect(call("delete_maintenance_device", { device_id: id, confirm_delete: true })).rejects.toThrow();
    expect(db.rpc).not.toHaveBeenCalled();
    db.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ error: { message: "stale" } });
    await expect(call("delete_maintenance_device", { ...edit, confirm_delete: true })).rejects.toThrow("stale");
    expect(db.rpc).toHaveBeenLastCalledWith("maintenance_apply_change", {
      _device_id: id, _action: "delete", _expected_updated_at: version,
    });
  });
  it("uses the change log for restoration", async () => {
    await call("list_maintenance_changes", {});
    expect(db.rpc).toHaveBeenLastCalledWith("maintenance_list_changes");
    await call("restore_maintenance_change", { device_id: id, expected_updated_at: null, change_id: 4 });
    expect(db.rpc).toHaveBeenLastCalledWith("maintenance_apply_change", {
      _device_id: id, _action: "restore", _expected_updated_at: null, _change_id: 4,
    });
  });
  it("returns all selected devices in report order or fails without a partial report", async () => {
    db.in.mockResolvedValueOnce({ data: [device, { id: other }] }).mockResolvedValueOnce({ data: [device] });
    const result = await call("get_maintenance_report_data", { device_ids: [other, id] });
    expect(result.structuredContent).toEqual({ devices: [{ id: other }, device], events: [] });
    await expect(call("get_maintenance_report_data", { device_ids: [other, id] })).rejects.toThrow("No device");
    await expect(call("get_maintenance_report_data", { device_ids: [id, id] })).rejects.toThrow("Duplicate");
    expect(db.insert).not.toHaveBeenCalled();
  });
});
