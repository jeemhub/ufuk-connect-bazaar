import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const env = parseEnv(readFileSync("../.env", "utf8"));
const project = "hytdpmtahcmztezhbooc";
const url = "https://" + project + ".supabase.co";
if (env.VITE_SUPABASE_URL !== url || !env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"))
  throw Error("Check the UFUK public project URL and publishable key");
const define = {
  "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify(project),
  UFUK_URL: JSON.stringify(url),
  UFUK_PUBLIC_KEY: JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY),
};
await build({
  entryPoints: process.argv.includes("--login-only") ? ["login.mjs"] : ["login.mjs", "server.mjs"],
  bundle: true, outdir: "dist", outExtension: { ".js": ".mjs" },
  platform: "node", format: "esm", target: "node22", define,
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  external: ["@inquirer/prompts", "@modelcontextprotocol/sdk/*", "@napi-rs/keyring",
    "proper-lockfile", "@supabase/supabase-js", "zod", "playwright-core"],
});
if (!process.argv.includes("--login-only")) {
  await build({ entryPoints: ["renderer.mjs"], bundle: true, platform: "browser",
    format: "iife", globalName: "ufukReports", outfile: "dist/renderer.js" });
}
