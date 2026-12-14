import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "tsdown";

const HERE = dirname(fileURLToPath(import.meta.url));
const DROP_CSS = "\0preview-css";

/** Preview-only build: bundles the real panel entry, dropping `import "./styles.css"` (linked in HTML). */
export default defineConfig({
  name: "dsh-ppt/preview",
  entry: { app: resolve(HERE, "app-main.tsx") },
  outDir: resolve(HERE, "dist"),
  format: "iife",
  platform: "browser",
  target: "es2022",
  dts: false,
  sourcemap: false,
  clean: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  // Everything is bundled: the preview page has no import map, so bare "react" must not survive.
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
  outputOptions: { entryFileNames: "app.js", name: "PreviewPanel" },
});
