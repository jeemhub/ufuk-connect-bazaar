import { chmod, mkdir, mkdtemp, copyFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

// Render only the site's bundled PDF functions in an isolated offline page.
export async function renderPdf(payload) {
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
  try {
    const page = await browser.newPage({ offline: true, acceptDownloads: true, timezoneId: "Asia/Baghdad" });
    await page.addScriptTag({ path: fileURLToPath(new URL("renderer.js", import.meta.url)) });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 90000 }),
      page.evaluate((data) => window.ufukReports.render(data), payload),
    ]);
    const folder = join(homedir(), "Documents", "UFUK Reports");
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const directory = await mkdtemp(join(folder, new Date().toISOString().slice(0, 10) + "-"));
    const path = join(directory, "maintenance-" + payload.kind + ".pdf");
    await copyFile(await download.path(), path);
    await chmod(path, 0o600);
    return path;
  } finally {
    await browser.close();
  }
}
