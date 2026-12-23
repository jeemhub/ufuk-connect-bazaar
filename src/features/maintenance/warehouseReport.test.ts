import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MaintenanceDevice } from "./model";
import { exportWarehouseReport, maxTitleLength } from "./warehouseReport";

const { save, setProperties, addPage } = vi.hoisted(() => ({
  save: vi.fn(), setProperties: vi.fn(), addPage: vi.fn(),
}));
vi.mock("jspdf", () => ({
  jsPDF: class {
    save = save;
    setProperties = setProperties;
    addPage = addPage;
    addImage() {}
  },
}));

const device: MaintenanceDevice = {
  id: "1", device_name: "جهاز تجريبي", serial_number: "TEST-1", owner_name: "مالك", owner_phone: "07000000000",
  location: "office", custom_location: null, status: "faulty", notes: "", received_at: "", updated_at: "",
};

describe("selected material PDFs", () => {
  const fillText = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillText, scale: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 8 }),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,dGVzdA==");
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    ["in", "تم إدخال المواد الآتية إلى المخزن"],
    ["out", "تم إخراج هذه المواد من المخزن"],
    ["sent", "تم ارسال هذه المواد"],
    ["received", "تم استلام هذه المواد"],
  ] as const)("prints the %s heading and gives it a distinct filename", async (kind, title) => {
    await exportWarehouseReport([device], kind);
    expect(fillText).toHaveBeenCalledWith(title, 397, 138);
    expect(setProperties).toHaveBeenCalledWith({ title });
    expect(save).toHaveBeenCalledWith(expect.stringContaining(`warehouse-${kind}-`));
  });

  it("repeats a wrapped custom title and leaves room for signatures", async () => {
    const title = "مواد ".repeat(22).trim();
    await exportWarehouseReport(Array(13).fill(device), { customTitle: "  " + title + "  " });
    expect(setProperties).toHaveBeenCalledWith({ title });
    expect(addPage).toHaveBeenCalledTimes(1);
    const lines = fillText.mock.calls.filter(([, x, y]) => x === 397 && y < 200).map(([text]) => text);
    expect(lines).toHaveLength(4);
    expect(lines.slice(0, 2).join(" ")).toBe(title);
    expect(lines.slice(2)).toEqual(lines.slice(0, 2));
    expect(fillText.mock.calls.filter(([text]) => text === "توقيع المُستلِم")).toHaveLength(1);
  });

  it("rejects empty selections and invalid custom titles before creating a file", async () => {
    await expect(exportWarehouseReport([], "sent")).rejects.toThrow("مادة واحدة");
    await expect(exportWarehouseReport([device], { customTitle: "  " })).rejects.toThrow("عنوان التقرير");
    await expect(exportWarehouseReport([device], { customTitle: "س".repeat(maxTitleLength + 1) })).rejects.toThrow("الحد الأقصى");
    expect(save).not.toHaveBeenCalled();
  });
});
