import { existsSync } from "node:fs";
import { join } from "node:path";

import { resolveCli, runCli } from "./cli.js";
import { createCreation, dirsFor, ensureDirs, inside, listCreations, listTemplates, markExported, writeWorkspaceManifest } from "./store.js";

interface Config {
  templatesDir?: string;
  creationsDir?: string;
  cliPath?: string;
}

interface ToolContext {
  tools: { register: (tool: unknown) => () => void };
  get?: (name: string) => unknown;
}

function workspaceOf(ctx: ToolContext, args: { workspace?: string }, exec: { agent?: { session?: unknown } }): string {
  if (typeof args.workspace === "string" && args.workspace.trim() !== "") return args.workspace.trim();
  const directory = ctx.get?.("workingDirectory") as
    | { get?: (session: unknown) => string; defaultDirectory?: string }
    | undefined;
  const session = exec.agent?.session;
  if (session && typeof directory?.get === "function") {
    try {
      const value = directory.get(session);
      if (typeof value === "string" && value.trim() !== "") return value;
    } catch {
      // fall through
    }
  }
  if (typeof directory?.defaultDirectory === "string" && directory.defaultDirectory.trim() !== "") {
    return directory.defaultDirectory;
  }
  throw new Error("无法确定当前工作区，请传 workspace");
}

export function registerTools(ctx: ToolContext, config: Config): Array<() => void> {
  const disposers: Array<() => void> = [];
  const tool = (definition: Record<string, unknown>) => {
    disposers.push(ctx.tools.register(definition) as () => void);
  };

  tool({
    name: "dsh_ppt_templates",
    description: "List DSH-PPT template packages and creations in the workspace's dsh-ppt-out folder.",
    parameters: {
      workspace: { type: "string", description: "Optional absolute workspace directory." },
    },
    isConcurrencySafe: () => true,
    execute: async (args: { workspace?: string }, exec: { agent?: { session?: unknown } }) => {
      const workspace = workspaceOf(ctx, args, exec);
      const dirs = dirsFor(workspace, config);
      await ensureDirs(dirs);
      const manifest = await writeWorkspaceManifest(dirs, config);
      return {
        ok: true,
        workspace,
        dirs: { root: dirs.root, templates: dirs.templates, creations: dirs.creations },
        manifest,
        templates: await listTemplates(dirs),
        creations: await listCreations(dirs),
      };
    },
  });

  tool({
    name: "dsh_ppt_import",
    description:
      "Import a .pptx as a DSH-PPT template (structure JSON + field guides + decoration assets + source.pptx) into dsh-ppt-out/templates.",
    parameters: {
      pptx: { type: "string", description: "Absolute path of the .pptx file." },
      name: { type: "string", description: "Optional template name (defaults to the file name)." },
      workspace: { type: "string", description: "Optional absolute workspace directory." },
    },
    isConcurrencySafe: () => false,
    execute: async (
      args: { pptx: string; name?: string; workspace?: string },
      exec: { agent?: { session?: unknown } },
    ) => {
      const workspace = workspaceOf(ctx, args, exec);
      const dirs = dirsFor(workspace, config);
      await ensureDirs(dirs);
      const cli = resolveCli(config.cliPath);
      if (!cli) throw new Error("找不到 pptx2html 可执行文件");
      const name = args.name ?? "template";
      const slug = name.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "template";
      let id = slug;
      let counter = 2;
      while (existsSync(join(dirs.templates, id))) id = `${slug}-${counter++}`;
      const target = join(dirs.templates, id);
      const result = await runCli(cli, ["template", args.pptx, "-o", target, "--name", name, "--json"], workspace);
      if (!result.ok) throw new Error(result.stderr.trim() || "导入失败");
      return { ok: true, id, dir: target, pages: result.json?.pages ?? 0 };
    },
  });

  tool({
    name: "dsh_ppt_create",
    description: "Create a new deck (creation) from a DSH-PPT template; the deck lives in dsh-ppt-out/creations/<id>/deck.",
    parameters: {
      templateId: { type: "string", description: "Template id from dsh_ppt_templates." },
      name: { type: "string", description: "Creation name." },
      workspace: { type: "string", description: "Optional absolute workspace directory." },
    },
    isConcurrencySafe: () => false,
    execute: async (
      args: { templateId: string; name: string; workspace?: string },
      exec: { agent?: { session?: unknown } },
    ) => {
      const workspace = workspaceOf(ctx, args, exec);
      const dirs = dirsFor(workspace, config);
      await ensureDirs(dirs);
      const creation = await createCreation(dirs, args.templateId, args.name);
      return { ok: true, creation, deckDir: join(dirs.creations, creation.id, "deck") };
    },
  });

  tool({
    name: "dsh_ppt_export",
    description:
      "Export a creation as a native .pptx. The pptx2html CLI writes it: it clones source.pptx and replaces text/images when the creation has a master, and builds the deck from JSON when it does not. Charts are written as native, editable PowerPoint charts either way.",
    parameters: {
      creationId: { type: "string", description: "Creation id from dsh_ppt_templates." },
      outPath: { type: "string", description: "Optional absolute output path inside the workspace." },
      workspace: { type: "string", description: "Optional absolute workspace directory." },
    },
    isConcurrencySafe: () => false,
    execute: async (
      args: { creationId: string; outPath?: string; workspace?: string },
      exec: { agent?: { session?: unknown } },
    ) => {
      const workspace = workspaceOf(ctx, args, exec);
      const dirs = dirsFor(workspace, config);
      const creationDir = inside(dirs.creations, args.creationId);
      if (!creationDir) throw new Error(`创作不存在：${args.creationId}`);
      const out = args.outPath ? inside(dirs.root, args.outPath) : join(creationDir, `${args.creationId}.pptx`);
      if (!out) throw new Error("导出路径必须位于工作区内");

      // All .pptx authoring lives in the C# CLI; the plugin only passes paths and reports the result.
      const cli = resolveCli(config.cliPath);
      if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");
      const result = await runCli(cli, ["pptx", creationDir, "-o", out, "--json"], workspace);
      if (!result.ok) throw new Error(result.stderr.trim() || "导出失败");
      await markExported(creationDir, out);
      const json = result.json ?? {};
      return {
        ok: true,
        path: out,
        mode: json.mode ?? "cloned",
        pages: json.pages ?? 0,
        charts: json.charts ?? 0,
        warnings: json.warnings ?? [],
      };
    },
  });

  return disposers;
}
