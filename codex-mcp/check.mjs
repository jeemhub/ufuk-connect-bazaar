import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const client = new Client({ name: "ufuk-connection-check", version: "1.0.0" });
try {
  await client.connect(new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL("dist/server.mjs", import.meta.url))] }));
  const { tools } = await client.listTools();
  console.log("Tools:", tools.length, tools.filter(t => t.name.includes("maintenance")).map(t => t.name));
  assert.equal(tools.length, 38);
  assert.equal(new Set(tools.map(t => t.name)).size, tools.length);
  assert(tools.find(t => t.name === "delete_maintenance_device").annotations.destructiveHint);
  for (const [name, args] of [["maintenance_summary", {}], ["list_maintenance_devices", { location: "baghdad", limit: 1 }], ["list_catalog_taxonomy", {}]]) {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) { console.log(name, result.content[0].text.slice(0,180)); process.exitCode = 1; break; }
    const d = result.structuredContent;
    if (name === "maintenance_summary") console.log("Devices:", d.total, "Baghdad:", d.byLocation.baghdad ?? 0);
    if (name === "list_catalog_taxonomy") console.log("Categories:", d.categories.length);
    if (name === "list_maintenance_devices" && d.devices.length) {
      const device_id = d.devices[0].id;
      const timeline = await client.callTool({ name: "get_maintenance_device", arguments: { device_id } });
      assert(!timeline.isError);
      assert.equal(timeline.structuredContent.device.id, device_id);
      console.log("Timeline read OK");
    }
  }
} finally { await client.close(); }
