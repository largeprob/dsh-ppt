#!/usr/bin/env node
// Portable workspace helper for the dsh-ppt skill. It works with the DSH plugin installed and on
// other Agent Skills platforms (Claude Code, Codex, Cursor, …): it reproduces the DSH
// dsh_ppt_templates / dsh_ppt_import / dsh_ppt_create / dsh_ppt_export tools on top of the native
// pptx2html CLI, sharing the same `<workspace>/.dsh-ppt/dirs.json` manifest and
// `dsh-ppt-out/{templates,creations}` layout so decks created anywhere open in the DSH workspace.
//
// Usage (from any directory; `<skill>` is the folder containing SKILL.md):
//   node <skill>/scripts/ppt.mjs paths   [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs init    [--workspace <dir>] [--templates-dir <p>] [--creations-dir <p>]
//   node <skill>/scripts/ppt.mjs templates [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs import <deck.pptx> [--name <n>] [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs create <templateId> --name <n> [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs freeform --name <n> [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs export [<creationId|creationDir>] [--out <file>] [--pages 1,3] [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs check  [<creationId|creationDir>] [--workspace <dir>]
//   node <skill>/scripts/ppt.mjs cli    [--workspace <dir>]
// Options: --cli <path> (explicit pptx2html), --json (accepted; output is always JSON).
// Output is JSON on stdout; errors print {"ok":false,"error":"..."} and exit 1.
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, delimiter, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(SCRIPTS_DIR, "..");
const PLUGIN_NAME = "dsh-ppt-plugin";

const USAGE = `dsh-ppt workspace helper

  node <skill>/scripts/ppt.mjs paths      [--workspace <dir>]
  node <skill>/scripts/ppt.mjs init       [--workspace <dir>] [--templates-dir <p>] [--creations-dir <p>]
  node <skill>/scripts/ppt.mjs templates  [--workspace <dir>]
  node <skill>/scripts/ppt.mjs import     <deck.pptx> [--name <name>] [--workspace <dir>]
  node <skill>/scripts/ppt.mjs create     <templateId> --name <name> [--workspace <dir>]
  node <skill>/scripts/ppt.mjs freeform   --name <name> [--workspace <dir>]
  node <skill>/scripts/ppt.mjs export     [<creationId|creationDir>] [--out <file>] [--pages 1,3] [--workspace <dir>]
  node <skill>/scripts/ppt.mjs check      [<creationId|creationDir>] [--workspace <dir>]
  node <skill>/scripts/ppt.mjs cli        [--workspace <dir>]

Options: --workspace/-w <dir> (default: $DSH_PPT_WORKSPACE or cwd), --cli <path> (pptx2html),
         --name/-n <name>, --out/-o <file>, --templates-dir <p>, --creations-dir <p>, --pages <list>.
All commands print JSON; failures print {"ok":false,"error":"..."} and exit 1.`;

class UserError extends Error {}

/* ----------------------------------- arguments ----------------------------------- */

function parseArgs(argv) {
  const options = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "-w" || arg === "-n" || arg === "-o") {
      const key = arg === "-w" ? "workspace" : arg === "-n" ? "name" : "out";
      if (index + 1 >= argv.length) throw new UserError(`缺少 ${arg} 的值`);
      options[key] = argv[++index];
    } else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const rawName = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      const key = rawName.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      if (eq >= 0) {
        options[key] = arg.slice(eq + 1);
      } else if (index + 1 < argv.length && !argv[index + 1].startsWith("-")) {
        options[key] = argv[++index];
      } else {
        options[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { command: positional.shift() ?? (options.help ? "" : "help"), positional, options };
}

/* ------------------------------------- files ------------------------------------- */

function readText(path) {
  return readFileSync(path, "utf8").replace(/^\uFEFF/, "");
}

function readJson(path) {
  try {
    const value = JSON.parse(readText(path));
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function slugify(name) {
  const slug = String(name ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "deck";
}

function safeId(value, what) {
  if (!value || value === "." || value === ".." || /[\\/]/.test(value)) {
    throw new UserError(`非法${what}：${value}`);
  }
  return value;
}

function uniqueName(parent, base) {
  let candidate = base;
  let counter = 2;
  while (existsSync(join(parent, candidate))) candidate = `${base}-${counter++}`;
  return candidate;
}

/* ------------------------------------ workspace ----------------------------------- */

function workspaceOf(options) {
  const raw = typeof options.workspace === "string" ? options.workspace : process.env.DSH_PPT_WORKSPACE;
  const workspace = resolve(raw && raw.trim() !== "" ? raw.trim() : process.cwd());
  if (!existsSync(workspace) || !statSync(workspace).isDirectory()) {
    throw new UserError(`工作区目录不存在：${workspace}`);
  }
  return workspace;
}

/** Resolves (and refreshes) `<workspace>/.dsh-ppt/dirs.json`, matching the plugin's manifest. */
function dirsOf(workspace, options = {}) {
  const manifestPath = join(workspace, ".dsh-ppt", "dirs.json");
  const existing = readJson(manifestPath);
  const same = existing && resolve(String(existing.workspace ?? "")) === workspace ? existing : null;
  const templatesDir =
    typeof options.templatesDir === "string"
      ? options.templatesDir
      : typeof same?.templatesDir === "string"
        ? same.templatesDir
        : "dsh-ppt-out/templates";
  const creationsDir =
    typeof options.creationsDir === "string"
      ? options.creationsDir
      : typeof same?.creationsDir === "string"
        ? same.creationsDir
        : "dsh-ppt-out/creations";
  const templates = isAbsolute(templatesDir) ? resolve(templatesDir) : resolve(workspace, templatesDir);
  const creations = isAbsolute(creationsDir) ? resolve(creationsDir) : resolve(workspace, creationsDir);
  mkdirSync(templates, { recursive: true });
  mkdirSync(creations, { recursive: true });
  const manifest = {
    format: "dsh-ppt/workspace",
    workspace,
    root: join(workspace, "dsh-ppt-out"),
    templates,
    creations,
    templatesDir,
    creationsDir,
    manifest: manifestPath,
    updatedAt: new Date().toISOString(),
  };
  const unchanged =
    same &&
    same.templates === templates &&
    same.creations === creations &&
    same.templatesDir === templatesDir &&
    same.creationsDir === creationsDir;
  if (!unchanged) {
    writeJson(manifestPath, manifest);
  } else if (existing) {
    manifest.updatedAt = existing.updatedAt;
  }
  return { workspace, templates, creations, templatesDir, creationsDir, root: manifest.root, manifestPath, manifest };
}

function resolveTarget(dirs, argument) {
  if (!argument || typeof argument !== "string") throw new UserError("缺少 creationId 或 creation 目录");
  const asPath = resolve(argument);
  if (existsSync(asPath) && statSync(asPath).isDirectory()) {
    return { creationDir: asPath, id: basename(asPath) };
  }
  const id = safeId(argument, " creationId");
  const dir = join(dirs.creations, id);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new UserError(`创作不存在：${id}（在 ${dirs.creations}）`);
  }
  return { creationDir: dir, id };
}

function deckDirectory(creationDir) {
  const nested = join(creationDir, "deck");
  const deck = existsSync(join(nested, "structure.json")) ? nested : existsSync(join(creationDir, "structure.json")) ? creationDir : null;
  if (!deck) throw new UserError(`找不到 deck/structure.json：${creationDir}`);
  return deck;
}

/* ---------------------------------- CLI locating ---------------------------------- */

function hostRid() {
  if (process.platform === "win32") return process.arch === "arm64" ? "win-arm64" : "win-x64";
  if (process.platform === "darwin") return `osx-${process.arch === "arm64" ? "arm64" : "x64"}`;
  if (process.platform === "linux") return `linux-${process.arch === "arm64" ? "arm64" : "x64"}`;
  return `${process.platform}-${process.arch}`;
}

function binaryName() {
  return process.platform === "win32" ? "pptx2html.exe" : "pptx2html";
}

function packageRootFrom(base) {
  try {
    const requireFrom = createRequire(join(base, "noop.js"));
    return dirname(requireFrom.resolve(`${PLUGIN_NAME}/package.json`));
  } catch {
    return null;
  }
}

function pluginRootOfSkill() {
  const candidate = resolve(SKILL_DIR, "..", "..");
  const pkg = readJson(join(candidate, "package.json"));
  return pkg && pkg.name === PLUGIN_NAME ? candidate : null;
}

function pluginRootFromCli(cliPath) {
  const candidate = resolve(dirname(cliPath), "..", "..");
  const pkg = readJson(join(candidate, "package.json"));
  return pkg && pkg.name === PLUGIN_NAME ? candidate : null;
}

function globalNpmRoot() {
  try {
    const windows = process.platform === "win32";
    // Run through cmd.exe on Windows instead of shell:true (which newer Node deprecates with args).
    const command = windows ? process.env.ComSpec || "cmd.exe" : "npm";
    const args = windows ? ["/d", "/s", "/c", "npm root -g"] : ["root", "-g"];
    const out = execFileSync(command, args, {
      encoding: "utf8",
      timeout: 10000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return out && existsSync(out) ? out : null;
  } catch {
    return null;
  }
}

function fileAt(path) {
  try {
    return existsSync(path) && statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

function locateCli(workspace, options) {
  const exe = binaryName();
  const rid = hostRid();
  const found = [];
  const push = (path, source) => {
    if (!path) return;
    const full = fileAt(resolve(path));
    if (full) found.push({ path: full, source });
  };

  if (typeof options.cli === "string") {
    const full = fileAt(resolve(options.cli));
    if (!full) throw new UserError(`--cli 指向的文件不存在：${options.cli}`);
    return { path: full, source: "--cli", rid };
  }
  for (const key of ["DSH_PPT_CLI", "PPTX2HTML_CLI"]) {
    const value = process.env[key];
    if (value && value.trim() !== "") {
      const full = fileAt(resolve(value.trim()));
      if (!full) throw new UserError(`${key} 指向的文件不存在：${value}`);
      return { path: full, source: key, rid };
    }
  }

  const packageRoots = new Set();
  const skillPlugin = pluginRootOfSkill();
  if (skillPlugin) packageRoots.add(skillPlugin);
  for (const base of [SKILL_DIR, workspace, process.cwd()]) {
    const root = packageRootFrom(base);
    if (root) packageRoots.add(root);
  }
  for (const root of packageRoots) push(join(root, "bundled-bin", rid, exe), `package:${root}`);

  const globalRoots = new Set();
  const npmRoot = globalNpmRoot();
  if (npmRoot) globalRoots.add(join(npmRoot, PLUGIN_NAME));
  if (process.env.APPDATA) globalRoots.add(join(process.env.APPDATA, "npm", "node_modules", PLUGIN_NAME));
  if (process.env.HOME) globalRoots.add(join(process.env.HOME, ".npm-global", "lib", "node_modules", PLUGIN_NAME));
  globalRoots.add(`/usr/local/lib/node_modules/${PLUGIN_NAME}`);
  globalRoots.add(`/opt/homebrew/lib/node_modules/${PLUGIN_NAME}`);
  for (const root of globalRoots) push(join(root, "bundled-bin", rid, exe), `global:${root}`);

  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (dir) push(join(dir, exe), "PATH");
  }

  if (found.length > 0) return { ...found[0], rid };
  return { path: null, source: null, rid };
}

function requireCli(workspace, options) {
  const located = locateCli(workspace, options);
  if (located.path) return located;
  throw new UserError(
    `找不到 pptx2html（当前平台 RID: ${located.rid}）。任选其一：\n` +
      `  1) npm install -g ${PLUGIN_NAME}（内置 win-x64 / osx-arm64 二进制）；或\n` +
      `  2) git clone https://github.com/largeprob/dsh-ppt 后直接使用仓库内的 skills/（自动命中 bundled-bin/${located.rid}/）；或\n` +
      `  3) 设置环境变量 DSH_PPT_CLI 或传 --cli <pptx2html 路径>。\n` +
      `  Linux / Intel Mac 未内置二进制：用 ppt-to-ppt 的 PPTXToHTML.Cli 自行构建后指向它。`,
  );
}

/** Windows' native CLI writes through the console code page (GBK on zh-CN); other builds emit UTF-8. */
function decodeCliBytes(bytes) {
  if (!bytes || bytes.length === 0) return "";
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder("gbk", { fatal: true }).decode(buffer);
    } catch {
      return buffer.toString("utf8");
    }
  }
}

function runCli(cli, args, cwd) {
  const result = spawnSync(cli, args, {
    cwd,
    // Keep raw bytes: the bundled Windows executable writes CP936 when stdout is a pipe.
    encoding: "buffer",
    timeout: 15 * 60 * 1000,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  const stdout = decodeCliBytes(result.stdout);
  const stderr = decodeCliBytes(result.stderr);
  const code = result.status ?? -1;
  let json = null;
  const start = stdout.indexOf("{");
  if (start >= 0) {
    try {
      json = JSON.parse(stdout.slice(start));
    } catch {
      json = null;
    }
  }
  const failure = result.error
    ? result.error.message
    : json && json.ok === false
      ? String(json.error ?? json.message ?? "导出失败")
      : (stderr.trim() || stdout.trim() || `pptx2html 退出码 ${code}`);
  return { ok: code === 0, code, stdout, stderr, json, failure };
}

/* ----------------------------------- subcommands ---------------------------------- */

function commandPaths(workspace, options) {
  const dirs = dirsOf(workspace, options);
  const located = locateCli(workspace, options);
  const cliPath = located.path;
  const plugin =
    pluginRootOfSkill() ??
    (cliPath ? pluginRootFromCli(cliPath) : null) ??
    packageRootFrom(workspace) ??
    packageRootFrom(process.cwd());
  const modelDocs = cliPath
    ? [join(dirname(cliPath), "data", "design"), plugin ? join(plugin, "bundled-bin", located.rid, "data", "design") : null].find(
        (candidate) => candidate && existsSync(candidate),
      ) ?? null
    : null;
  const effectsDir = plugin ? [join(plugin, "resources", "dbjson")].find((candidate) => existsSync(candidate)) ?? null : null;
  return {
    ok: true,
    workspace,
    skill: SKILL_DIR,
    scripts: SCRIPTS_DIR,
    plugin: plugin ?? null,
    rid: located.rid,
    cli: cliPath,
    cliSource: located.source,
    dirs: { root: dirs.workspace, templates: dirs.templates, creations: dirs.creations },
    manifest: dirs.manifestPath,
    modelDocs,
    effectsDir,
  };
}

function commandInit(workspace, options) {
  const dirs = dirsOf(workspace, options);
  return {
    ok: true,
    workspace,
    dirs: { root: dirs.workspace, templates: dirs.templates, creations: dirs.creations },
    manifest: dirs.manifestPath,
  };
}

function listTemplates(dirs) {
  const result = [];
  let entries;
  try {
    entries = readdirSync(dirs.templates, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = join(dirs.templates, entry.name);
    if (!existsSync(join(dir, "structure.json"))) continue;
    const meta = readJson(join(dir, "meta.json"));
    const index = readJson(join(dir, "structure.json"));
    result.push({
      id: entry.name,
      name: typeof meta?.name === "string" ? meta.name : entry.name,
      pages: Array.isArray(index?.pages) ? index.pages.length : 0,
      bytes: dirSize(dir),
      updatedAt: safeStat(dir),
      source: existsSync(join(dir, "source.pptx")),
    });
  }
  result.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return result;
}

function safeStat(path) {
  try {
    return statSync(path).mtime.toISOString();
  } catch {
    return "";
  }
}

function dirSize(path) {
  let total = 0;
  const stack = [path];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        try {
          total += statSync(full).size;
        } catch {
          // ignore files removed while walking
        }
      }
    }
  }
  return total;
}

function listCreations(dirs) {
  const result = [];
  let entries;
  try {
    entries = readdirSync(dirs.creations, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = join(dirs.creations, entry.name);
    if (!existsSync(join(dir, "deck", "structure.json"))) continue;
    const meta = readJson(join(dir, "meta.json"));
    const index = readJson(join(dir, "deck", "structure.json"));
    result.push({
      id: entry.name,
      name: typeof meta?.name === "string" ? meta.name : entry.name,
      templateId: typeof meta?.templateId === "string" ? meta.templateId : null,
      status: meta?.status === "exported" ? "exported" : "draft",
      pages: Array.isArray(index?.pages) ? index.pages.length : 0,
      updatedAt: safeStat(dir),
      exportPath: typeof meta?.exportPath === "string" ? meta.exportPath : null,
    });
  }
  result.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return result;
}

function commandTemplates(workspace, options) {
  const dirs = dirsOf(workspace, options);
  return {
    ok: true,
    workspace,
    dirs: { root: workspace, templates: dirs.templates, creations: dirs.creations },
    manifest: dirs.manifestPath,
    templates: listTemplates(dirs),
    creations: listCreations(dirs),
  };
}

function scaffoldMaterials(creationDir) {
  for (const sub of ["raw", "processed", "reference", "question-user-answer"]) {
    mkdirSync(join(creationDir, "materials", sub), { recursive: true });
  }
  const index = join(creationDir, "materials", "materials-index.md");
  if (!existsSync(index)) {
    writeFileSync(
      index,
      "# Materials Index\n\n> 本 deck 的素材索引（raw / processed / reference / question-user-answer）。新增素材时同步登记。\n",
      "utf8",
    );
  }
}

function commandImport(workspace, options, positional) {
  const input = positional[0];
  if (!input) throw new UserError("用法：ppt.mjs import <deck.pptx> [--name <模板名>]");
  const pptx = resolve(input);
  if (!existsSync(pptx) || !statSync(pptx).isFile()) throw new UserError(`找不到 .pptx：${pptx}`);
  const dirs = dirsOf(workspace, options);
  const cli = requireCli(workspace, options);
  const friendly = typeof options.name === "string" && options.name.trim() !== "" ? options.name.trim() : basename(pptx, extname(pptx));
  const id = uniqueName(dirs.templates, slugify(friendly));
  const target = join(dirs.templates, id);
  const result = runCli(cli.path, ["template", pptx, "-o", target, "--name", friendly, "--json"], workspace);
  if (!result.ok || !result.json) throw new UserError(result.failure);
  const now = new Date().toISOString();
  writeJson(join(target, "meta.json"), {
    id,
    name: friendly,
    pages: result.json.pages ?? 0,
    blocks: result.json.blocks ?? 0,
    createdAt: now,
    updatedAt: now,
  });
  return {
    ok: true,
    id,
    name: friendly,
    dir: target,
    pages: result.json.pages ?? 0,
    blocks: result.json.blocks ?? 0,
  };
}

function commandCreate(workspace, options, positional) {
  const templateId = safeId(positional[0], "模板 id");
  const name = typeof options.name === "string" && options.name.trim() !== "" ? options.name.trim() : null;
  if (!name) throw new UserError("用法：ppt.mjs create <templateId> --name <成品标题>");
  const dirs = dirsOf(workspace, options);
  const templateDir = join(dirs.templates, templateId);
  if (!existsSync(templateDir) || !existsSync(join(templateDir, "structure.json"))) {
    throw new UserError(`模板不存在：${templateId}（用 ppt.mjs templates 查看可用模板）`);
  }
  const id = uniqueName(dirs.creations, slugify(name));
  const target = join(dirs.creations, id);
  mkdirSync(join(target, "deck"), { recursive: true });
  cpSync(templateDir, join(target, "deck"), { recursive: true });
  const templateMeta = readJson(join(templateDir, "meta.json"));
  const index = readJson(join(target, "deck", "structure.json"));
  const pages = Array.isArray(index?.pages) ? index.pages.length : 0;
  const now = new Date().toISOString();
  writeJson(join(target, "meta.json"), {
    id,
    name,
    templateId,
    templateName: typeof templateMeta?.name === "string" ? templateMeta.name : templateId,
    status: "draft",
    pages,
    createdAt: now,
    updatedAt: now,
  });
  scaffoldMaterials(target);
  return {
    ok: true,
    id,
    dir: target,
    deckDir: join(target, "deck"),
    creation: { id, name, templateId, templateName: templateMeta?.name ?? templateId, status: "draft", pages, updatedAt: now },
  };
}

function commandFreeform(workspace, options, positional) {
  const name =
    typeof options.name === "string" && options.name.trim() !== ""
      ? options.name.trim()
      : typeof positional[0] === "string" && positional[0].trim() !== ""
        ? positional[0].trim()
        : null;
  if (!name) throw new UserError("用法：ppt.mjs freeform --name <成品标题>");
  const dirs = dirsOf(workspace, options);
  const id = uniqueName(dirs.creations, slugify(name));
  const target = join(dirs.creations, id);
  mkdirSync(join(target, "deck"), { recursive: true });
  mkdirSync(join(target, "design"), { recursive: true });
  mkdirSync(join(target, "temp-graph"), { recursive: true });
  scaffoldMaterials(target);
  const now = new Date().toISOString();
  writeJson(join(target, "meta.json"), {
    id,
    name,
    templateId: null,
    templateName: "自由设计",
    status: "draft",
    pages: 0,
    createdAt: now,
    updatedAt: now,
  });
  return {
    ok: true,
    id,
    dir: target,
    deckDir: join(target, "deck"),
    designDir: join(target, "design"),
    materialsDir: join(target, "materials"),
    creation: { id, name, templateId: null, templateName: "自由设计", status: "draft", pages: 0, updatedAt: now },
  };
}

function commandExport(workspace, options, positional) {
  const dirs = dirsOf(workspace, options);
  const { creationDir, id } = resolveTarget(dirs, positional[0]);
  const deckDir = deckDirectory(creationDir);
  const cli = requireCli(workspace, options);
  const meta = readJson(join(creationDir, "meta.json"));
  const output = typeof options.out === "string" && options.out.trim() !== ""
    ? isAbsolute(options.out)
      ? options.out
      : resolve(workspace, options.out)
    : join(creationDir, `${id}.pptx`);
  mkdirSync(dirname(output), { recursive: true });
  const args = ["pptx", creationDir, "-o", output, "--json"];
  if (typeof options.pages === "string" && options.pages.trim() !== "") args.push("--pages", options.pages.trim());
  const result = runCli(cli.path, args, workspace);
  if (!result.ok || !result.json) throw new UserError(result.failure);
  if (meta) {
    meta.status = "exported";
    meta.exportPath = output;
    if (typeof result.json.pages === "number") meta.pages = result.json.pages;
    meta.updatedAt = new Date().toISOString();
    writeJson(join(creationDir, "meta.json"), meta);
  }
  return { ...result.json, ok: true, out: output, deck: deckDir };
}

function collectMedia(slide, out) {
  const walkBlock = (block) => {
    if (!block || typeof block !== "object") return;
    if (block.fill && typeof block.fill === "object" && block.fill.kind === "picture" && typeof block.fill.src === "string") {
      out.add(block.fill.src);
    }
    for (const layer of Array.isArray(block.content) ? block.content : []) {
      if (!layer || typeof layer !== "object") continue;
      if (typeof layer.src === "string" && (layer.type === "image" || layer.type === "video")) out.add(layer.src);
      if (typeof layer.poster === "string" && layer.type === "video") out.add(layer.poster);
      if (layer.type === "group") {
        for (const child of Array.isArray(layer.children) ? layer.children : []) walkBlock(child);
      }
    }
  };
  for (const block of Array.isArray(slide.blocks) ? slide.blocks : []) walkBlock(block);
}

function basicDeckCheck(deckDir) {
  const errors = [];
  const warnings = [];
  const structure = readJson(join(deckDir, "structure.json"));
  if (!structure) {
    errors.push("structure.json 缺失或不是合法 JSON");
    return { errors, warnings };
  }
  const pages = Array.isArray(structure.pages) ? structure.pages : null;
  if (!pages) {
    errors.push("structure.json 没有 pages 数组");
    return { errors, warnings };
  }
  if (pages.length === 0) warnings.push("structure.json 的 pages 为空");
  const seenFiles = new Set();
  pages.forEach((entry, pageIndex) => {
    const file = entry?.file;
    if (typeof file !== "string" || file === "") {
      errors.push(`pages[${pageIndex}] 缺少 file`);
      return;
    }
    if (seenFiles.has(file)) errors.push(`pages[${pageIndex}] 重复引用 ${file}`);
    seenFiles.add(file);
    const slidePath = join(deckDir, file);
    if (!existsSync(slidePath)) {
      errors.push(`pages[${pageIndex}] 文件不存在：${file}`);
      return;
    }
    const slide = readJson(slidePath);
    if (!slide) {
      errors.push(`${file}: 不是合法 JSON`);
      return;
    }
    const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
    if (blocks.length === 0) warnings.push(`${file}: blocks 为空`);
    const ids = new Set();
    for (const block of blocks) {
      if (typeof block?.id === "string" && block.id !== "") {
        if (ids.has(block.id)) errors.push(`${file}: block id 重复 "${block.id}"`);
        ids.add(block.id);
      } else {
        warnings.push(`${file}: 存在没有 id 的 block`);
      }
    }
    const media = new Set();
    for (const block of blocks) {
      const holder = { blocks: [block] };
      collectMedia(holder, media);
    }
    for (const src of media) {
      if (/^[a-z]+:\/\//i.test(src) || src.startsWith("data:") || /[\\/]/.test(src)) continue;
      const candidates = [
        join(deckDir, "media", src),
        join(deckDir, "assets", "design", src),
        join(deckDir, "assets", src),
      ];
      if (!candidates.some((candidate) => existsSync(candidate))) {
        warnings.push(`${file}: 媒体文件不存在 deck/media/${src}（或 assets/design/${src}）`);
      }
    }
    const timeline = Array.isArray(slide.timeline) ? slide.timeline : [];
    timeline.forEach((entry, entryIndex) => {
      if (!ids.has(entry?.target)) {
        errors.push(`${file}: timeline[${entryIndex}] 的 target "${entry?.target}" 不在本页 block id 中`);
      }
    });
  });
  return { errors, warnings };
}

function commandCheck(workspace, options, positional) {
  const dirs = dirsOf(workspace, options);
  const { creationDir } = resolveTarget(dirs, positional[0]);
  const deckDir = deckDirectory(creationDir);
  const basic = basicDeckCheck(deckDir);
  const located = locateCli(workspace, options);
  let cli = { available: false, ok: null, output: "" };
  if (located.path) {
    // The bundled CLI ships `data/design` only, not `data/dbjson`; pass the plugin's effect catalog
    // explicitly so `check` can validate effect ids in this workspace/package.
    const plugin = pluginRootOfSkill() ?? pluginRootFromCli(located.path) ?? packageRootFrom(workspace) ?? packageRootFrom(process.cwd());
    const definitions = [plugin ? join(plugin, "resources", "dbjson") : null, join(dirname(located.path), "data", "dbjson")].find(
      (candidate) => candidate && existsSync(candidate),
    );
    const args = ["check", deckDir];
    if (definitions) args.push("--definitions", definitions);
    const result = runCli(located.path, args, workspace);
    cli = {
      available: true,
      ok: result.ok,
      output: [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join("\n"),
    };
  }
  return {
    ok: basic.errors.length === 0 && (cli.available ? cli.ok === true : true),
    deck: deckDir,
    errors: basic.errors,
    warnings: basic.warnings,
    cli,
  };
}

function commandCli(workspace, options) {
  const located = requireCli(workspace, options);
  return { ok: true, cli: located.path, source: located.source, rid: located.rid };
}

/* -------------------------------------- main -------------------------------------- */

function main() {
  const { command, positional, options } = parseArgs(process.argv.slice(2));
  if (options.help || command === "help") {
    console.log(USAGE);
    return 0;
  }
  if (!["paths", "init", "templates", "import", "create", "freeform", "export", "check", "cli"].includes(command)) {
    throw new UserError(`未知命令：${command}\n\n${USAGE}`);
  }
  const workspace = workspaceOf(options);
  let result;
  switch (command) {
    case "paths":
      result = commandPaths(workspace, options);
      break;
    case "init":
      result = commandInit(workspace, options);
      break;
    case "templates":
      result = commandTemplates(workspace, options);
      break;
    case "import":
      result = commandImport(workspace, options, positional);
      break;
    case "create":
      result = commandCreate(workspace, options, positional);
      break;
    case "freeform":
      result = commandFreeform(workspace, options, positional);
      break;
    case "export":
      result = commandExport(workspace, options, positional);
      break;
    case "check":
      result = commandCheck(workspace, options, positional);
      break;
    case "cli":
      result = commandCli(workspace, options);
      break;
    default:
      throw new UserError(`未知命令：${command}`);
  }
  console.log(JSON.stringify(result, null, 2));
  return result?.ok === false ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }, null, 2));
  process.exitCode = 1;
}
