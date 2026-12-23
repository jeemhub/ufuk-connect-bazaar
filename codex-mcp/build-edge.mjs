// Produce a self-contained copy for the Supabase editor without resolving npm dependencies in the dashboard.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const project = parseEnv(readFileSync(".env", "utf8")).VITE_SUPABASE_PROJECT_ID;
if (project !== "hytdpmtahcmztezhbooc") throw Error("Unexpected Supabase project");
await build({
  stdin: { contents: `
    import { createSupabaseHandler } from "@lovable.dev/mcp-js/stacks/supabase";
    import definition from "./src/lib/mcp/index";
    Deno.serve(createSupabaseHandler(definition, {functionName:"mcp"}));
  `, resolveDir: process.cwd() },
  platform: "browser", target: "es2022", format: "esm", bundle: true, minify: true, lineLimit: 200,
  legalComments: "inline", outfile: "codex-mcp/dist/edge.js",
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  define: { "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify(project) },
});
