import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { cleanName, parseReport, type Cell } from "./report";

GlobalWorkerOptions.workerSrc = workerUrl;

export async function readPdf(file: File) {
  if (file.size > 15 * 1024 * 1024) throw Error("File too large");
  const task = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 200) throw Error("Too many pages");
    const pages: Cell[][] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const cells: Cell[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        cells.push({
          text: cleanName(item.str),
          x: item.transform[4] + item.width / 2,
          y: item.transform[5],
        });
      }
      pages.push(cells);
      page.cleanup();
    }
    return parseReport(pages);
  } finally {
    await task.destroy();
  }
}
