import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import Accounts from "./Accounts";
import { listArchives, loadArchive } from "@/features/alameer/api";
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/features/alameer/api", () => ({
  listArchives: vi.fn(),
  loadArchive: vi.fn(),
}));
vi.mock("@/components/admin/AlameerDialog", () => ({ default: () => null }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const doc = {
  shop_no: 7,
  menu_no: "A-123",
  menu_date: "2026-12-20",
  custom_no: 1,
  pay_type: 2,
  coin: 2,
};
const line = { seq: 7, auto_seq: 1, item_no: 4, qty: 2, price_id: "13000" };
const sample = {
  tables: {
    item: [{ item_no: 4, item_name: "Cable", item_bal: 1 }],
    person: [{ p_no: 1, p_name: "Example" }],
    sale: [doc],
    shop: [doc],
    sale_menu: [line],
    shop_menu: [{ ...line, qty: 3 }],
    mony: [{ mony_no: "M-1", amount_id: 3 }],
    blance_mony: [{ mony_id: 17 }],
    sale_his: [{ ...doc, menu_no: "H-34" }],
  },
  counts: {},
};
function tab(name: RegExp) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
}
describe("Accounts", () => {
  it("shows six tabs with an empty archive", async () => {
    vi.mocked(listArchives).mockResolvedValue([]);
    render(<Accounts />);
    await screen.findByText(/لا توجد نسخة/);
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(loadArchive).not.toHaveBeenCalled();
  });
  it("separates invoices sharing an ID, cash and history", async () => {
    vi.mocked(listArchives).mockResolvedValue([
      { id: 1, created_at: "2026-12-20", actor: "a", counts: {} },
    ]);
    vi.mocked(loadArchive).mockResolvedValue(sample);
    render(<Accounts />);
    await screen.findByText("A-123");
    for (const [name, total] of [
      [/فواتير البيع/, "26,000 IQD"],
      [/فواتير المشتريات/, "39,000 IQD"],
    ] as const) {
      tab(name);
      fireEvent.click(screen.getByText("التفاصيل"));
      const d = within(screen.getByRole("dialog"));
      expect(d.getByText("Cable")).toBeInTheDocument();
      expect(d.getByText(total)).toBeInTheDocument();
      fireEvent.click(d.getByText("Close"));
    }
    tab(/حركة مادة/);
    fireEvent.change(screen.getByLabelText(/اختر المادة/), {
      target: { value: "cab" },
    });
    fireEvent.click(screen.getByText("Cable"));
    expect(screen.getByText("13,000 IQD")).toBeInTheDocument();
    fireEvent.click(screen.getByText("عرض الفاتورة"));
    expect(
      within(screen.getByRole("dialog")).getByText("حفظ PDF"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    tab(/كشف حساب زبون/);
    fireEvent.change(screen.getByLabelText(/اسم الزبون/), {
      target: { value: "exam" },
    });
    fireEvent.click(screen.getByText("Example"));
    expect(screen.getAllByText("13,000 له").length).toBeGreaterThan(0);
    expect(screen.getByText("حفظ PDF")).toBeInTheDocument();
    tab(/الصندوق/);
    expect(screen.getByText("M-1")).toBeInTheDocument();
    expect(screen.getByText("17 IQD")).toBeInTheDocument();
    tab(/السجلات السابقة/);
    expect(screen.getByText("H-34")).toBeInTheDocument();
    expect(screen.queryByText("A-123")).toBeNull();
  });
});
