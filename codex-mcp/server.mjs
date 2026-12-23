import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import definition from "../src/lib/mcp/index";
import { reportData, reportIds } from "../src/lib/mcp/maintenance";
import { context } from "./auth.mjs";
import { renderPdf } from "./pdf.mjs";

// Bind the shared site handlers to the same project used by login, regardless of shell variables.
process.env.SUPABASE_URL = UFUK_URL;
process.env.SUPABASE_PUBLISHABLE_KEY = UFUK_PUBLIC_KEY;
const { name, version, instructions, tools } = definition;
const server = new McpServer({ name, version }, {
  instructions: instructions + " For PDF files use export_maintenance_pdf. Use login only through UFUK Login.command on the Mac. Never request passwords or tokens in chat.",
});

for (const tool of tools) {
  const { name, title, description, annotations, handler, inputSchema } = tool;
  const schema = { ...inputSchema };
  let detail = description;
  if (name === "set_product_datasheet") {
    // This process runs on the user's LAN. Do not download arbitrary URLs.
    delete schema.pdf_url;
    detail = "Admin only. Attach a PDF by uploaded storage_path or pdf_base64, or remove it. Remote URL downloads are disabled locally.";
  }
  server.registerTool(name, { title, description: detail, annotations, inputSchema: z.object(schema).strict() },
    async (input) => handler(input, await context()));
}

server.registerTool("export_maintenance_pdf", {
  title: "تصدير تقرير الصيانة PDF",
  description: "Create a private A4 PDF on this Mac using selected device IDs. in/out = warehouse, sent/received = dispatch/receipt, custom = your title, summary/timeline = device reports. No site data changes. Returns the local path.",
  inputSchema: {
    device_ids: reportIds,
    kind: z.enum(["in", "out", "sent", "received", "custom", "summary", "timeline"]),
    title: z.string().trim().min(1).max(120).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, async ({ device_ids, kind, title }) => {
  if ((kind === "custom") !== Boolean(title)) throw Error("Supply a title only for a custom report.");
  const data = await reportData(await context(), device_ids, kind === "timeline");
  const path = await renderPdf({ ...data, kind, title });
  return { content: [{ type: "text", text: path }], structuredContent: { path, count: data.devices.length, kind } };
});

await server.connect(new StdioServerTransport());
