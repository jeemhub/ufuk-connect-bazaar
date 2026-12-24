import { defineConfig, type Plugin } from "vite";
import { build } from "esbuild";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";


// Keep the Access parser and its Node shims out of the main application.
function alameerReader(): Plugin {
  const id = "virtual:alameer-reader";
  return {
    name: "alameer-reader",
    resolveId(name) { return name === id ? "\0" + id : null; },
    async load(name) {
      if (name !== "\0" + id) return null;
      const result = await build({
        entryPoints: ["src/features/alameer/worker.ts"],
        inject: ["src/features/alameer/shim.ts"],
        alias: { stream: "stream-browserify" },
        platform: "browser", bundle: true, minify: true, write: false, metafile: true,
      });
      for (const file of Object.keys(result.metafile.inputs)) if (file.startsWith("src/")) this.addWatchFile(path.resolve(file));
      return "export default " + JSON.stringify(result.outputFiles[0].text);
    },
  };
}

export default defineConfig(({ mode }) => ({
  server: {
    host: "127.0.0.1",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), alameerReader(), mcpPlugin(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
