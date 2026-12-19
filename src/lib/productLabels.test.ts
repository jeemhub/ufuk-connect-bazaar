import { describe, it, expect, vi } from "vitest";
import jsQR from "jsqr";
import { LABEL_SIZE, productLabelName, productLabelQr, productLabelUrl, createProductLabelsPdf } from "./productLabels";

const id = "87d40b8c-7dbf-4bc3-8493-086bf1b7a987";
const sample = { id, nameData: "  اسم الداتا  ", nameAr: "اسم الموقع" };
describe("product labels", () => {
  it("uses the data name and a public, stable product URL", () => {
    expect(productLabelName(sample)).toBe("اسم الداتا");
    expect(productLabelName({ ...sample, nameData: "" })).toBe("اسم الموقع");
    expect(productLabelUrl(id)).toBe("https://ufukalbasra.com/products/" + id);
  });
  it("decodes the exact URL from a thermal-resolution QR", () => {
    const m = productLabelQr(id);
    const scale = 5, dim = (m.size + 8) * scale;
    const image = new Uint8ClampedArray(dim * dim * 4).fill(255);
    for (let y = 0; y < dim; y++) for (let x = 0; x < dim; x++) {
      const row = Math.floor(y / scale) - 4, col = Math.floor(x / scale) - 4;
      if (row >= 0 && col >= 0 && row < m.size && col < m.size && m.get(row, col)) image.fill(0, (y * dim + x) * 4, (y * dim + x) * 4 + 3);
    }
    expect(jsQR(image, dim, dim)?.data).toBe(productLabelUrl(id));
  });
  it("makes one correctly sized PDF page per product", async () => {
    const fillText = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(), fillText, measureText: (value: string) => ({ width: value.length * 12 }),
    } as unknown as CanvasRenderingContext2D);
    const toDataUrl = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC"
    );
    try {
      const list = Array.from({ length: 48 }, (_, i) => ({ ...sample, id: id.slice(0, -4) + i.toString().padStart(4, "0") }));
      const pdf = await createProductLabelsPdf(list);
      expect(pdf.getNumberOfPages()).toBe(48);
      expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(LABEL_SIZE[0]);
      expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(LABEL_SIZE[1]);
      expect(fillText).toHaveBeenCalledTimes(48);
    } finally { getContext.mockRestore(); toDataUrl.mockRestore(); }
  });
});
