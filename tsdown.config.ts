import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "tsdown";

const ROOT = dirname(fileURLToPath(import.meta.url));
/** Internal naming for build names and CSS tags; it is not the browser module id. */
const PLUGIN_ID = "dsh-ppt";
/**
 * The browser module loader registers each plugin bundle under its **package name**
 * (`__ModuleLoader__.load({ id: <package name> })`); a mismatch keeps the client
 * plugin from loading, so read the id from the manifest instead of hard-coding it.
 */
const PACKAGE_NAME = (JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as { name: string }).name;
const CSS_PREFIX = "\0dsh-ppt-css:";
const CSS_SUFFIX = ".mjs";

/** Supplied by the DSH browser module table; bundling them would create a second React. */
const CLIENT_EXTERNALS = [
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
] as const;

function inlineCss() {
  return {
    name: "dsh-ppt-inline-css",
    resolveId(source: string, importer?: string) {
      if (!source.endsWith(".css")) return null;
      const file = importer === undefined ? source : resolve(dirname(importer), source);
      return `${CSS_PREFIX}${relative(ROOT, file).replaceAll("\\", "/")}${CSS_SUFFIX}`;
    },
    async load(id: string) {
      if (!id.startsWith(CSS_PREFIX)) return null;
      const file = resolve(ROOT, id.slice(CSS_PREFIX.length, -CSS_SUFFIX.length));
      const css = await readFile(file, "utf8");
      const tag = `${PLUGIN_ID}/${basename(file)}`;
      const registry = resolve(ROOT, "src/client/pluginCss.ts");
      return [
        `import { registerPluginCss } from ${JSON.stringify(registry)};`,
        `registerPluginCss(${JSON.stringify(tag)}, ${JSON.stringify(css)});`,
        "export default {};",
      ].join("\n");
    },
  };
}

export default defineConfig([
  {
    name: `${PLUGIN_ID}/host`,
    entry: { index: "src/host/index.ts" },
    outDir: "lib",
    format: "esm",
    platform: "node",
    target: "es2024",
    fixedExtension: false,
    dts: false,
    clean: false,
  },
  {
    name: `${PLUGIN_ID}/client`,
    entry: { client: "src/client/index.tsx" },
    outDir: "lib",
    format: "cjs",
    platform: "browser",
    target: "es2022",
    fixedExtension: false,
    dts: false,
    sourcemap: false,
    clean: false,
    deps: {
      neverBundle: [...CLIENT_EXTERNALS],
      alwaysBundle: (id: string) =>
        CLIENT_EXTERNALS.includes(id as (typeof CLIENT_EXTERNALS)[number]) ? undefined : true,
      onlyBundle: false,
    },
    /**
     * The browser has no `process`; bundled libraries (ECharts/zrender) read
     * `process.env.NODE_ENV` in their development checks, which would throw
     * `ReferenceError: process is not defined` once the panel mounts. Replace it at
     * build time so those branches are eliminated instead of evaluated in the page.
     */
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    plugins: [inlineCss()],
    outputOptions: {
      entryFileNames: "client.js",
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_NAME)}, factory: (require) => {`,
      intro: "var module = { exports: {} }; var exports = module.exports;",
      footer: "return module.exports; } });",
    },
  },
]);
