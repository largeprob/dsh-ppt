import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "tsdown";

const HERE = dirname(fileURLToPath(import.meta.url));
const DROP_CSS = "\0preview-css";

/** Preview-only build for the workspace layout harness. */
export default defineConfig({
  name: "dsh-ppt/preview-workspace",
  entry: { workspace: resolve(HERE, "workspace-main.tsx") },
  outDir: resolve(HERE, "dist"),
  format: "iife",
  platform: "browser",
  target: "es2022",
  dts: false,
  sourcemap: false,
  clean: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  deps: { neverBundle: [], alwaysBundle: () => true, onlyBundle: false },
  plugins: [
    {
      name: "drop-css",
      resolveId(source: string) {
        return source.endsWith(".css") ? DROP_CSS : null;
      },
      load(id: string) {
        return id === DROP_CSS ? "export default {};" : null;
      },
    },
  ],
  outputOptions: { entryFileNames: "workspace.js", name: "PreviewWorkspace" },
});
