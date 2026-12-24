import { beforeEach, it, expect, vi } from "vitest";
import { saveStock } from "./save";

const query = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  single: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: query }));
const product = {
  id: "abc",
  updated_at: "v1",
  stock: 774,
  name_data: "Cable",
  name_ar: "",
  name_en: "",
  is_active: true,
};
const line = { no: 1, name: "Cable", code: "527", quantity: 77.4 };
const other = { ...product, id: "def", name_data: "Other" };
beforeEach(() => vi.clearAllMocks());

it("writes only confirmed fields, guards the preview version and zeros last", async () => {
  query.single
    .mockResolvedValueOnce({ data: { ...product, stock: 77 } })
    .mockResolvedValueOnce({ data: { ...other, stock: 0 } });
  const tick = vi.fn();
  expect(await saveStock([{ line, product }], [other], tick)).toBe(2);
  expect(query.update.mock.calls).toEqual([[{ stock: 77 }], [{ stock: 0 }]]);
  expect(query.eq).toHaveBeenCalledWith("updated_at", "v1");
  expect(query.eq).toHaveBeenCalledWith("stock", 774);
  expect(tick).toHaveBeenLastCalledWith(2);
});
it("persists a manual link with the quantity", async () => {
  query.single.mockResolvedValueOnce({ data: { ...other, name_data: "Cable", stock: 77 } });
  await saveStock([{ line, product: other }], [], vi.fn());
  expect(query.update).toHaveBeenCalledWith({ name_data: "Cable", stock: 77 });
});
it("does not zero after conflicts or submit the same product twice", async () => {
  await expect(saveStock([{ line, product }], [product], vi.fn())).rejects.toThrow();
  expect(query.update).not.toHaveBeenCalled();
  query.single.mockResolvedValueOnce({ error: new Error("conflict") });
  await expect(saveStock([{ line, product }], [other], vi.fn())).rejects.toThrow();
  expect(query.update).toHaveBeenCalledTimes(1);
});
