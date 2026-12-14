import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { resolveCli, runCli } from "./cli.js";
import { checkForUpdate } from "./update.js";
import { readCover } from "./cover.js";
import { revealInFileManager } from "./reveal.js";
import { readDeckDocument, saveMediaBytes, resolveMediaFile, writeDeckDocument } from "./deckfile.js";
import { RESOURCES } from "./paths.js";
import {
  createCreation,
  dirsFor,
  ensureDirs,
  inside,
  listCreations,
  listTemplates,
  markExported,
  safeFileName,
  slugify,
  writeWorkspaceManifest,
} from "./store.js";

interface PluginConfig {
  templatesDir?: string;
  creationsDir?: string;
  cliPath?: string;
}

const PREFIX = "/dsh-ppt/api";

type Handler = (request: any, response: any) => void;

function send(response: any, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function readBody(request: any, limit = 220 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error("upload too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function requireWorkspace(url: URL): string {
  const workspace = url.searchParams.get("workspace");
  if (!workspace) throw new Error("缺少 workspace 参数");
  const root = resolve(workspace);
  if (!existsSync(root)) throw new Error(`工作区不存在：${root}`);
  return root;
}

/** Registers the panel's same-origin routes; no separate server or port is opened. */
export function registerRoutes(ctx: any, config: PluginConfig): Array<() => void> {
  const disposers: Array<() => void> = [];

  const route = (path: string, handler: Handler) => {
    disposers.push(
      ctx.webServer.register({ kind: "exact", path, handler }) as () => void,
    );
  };

  route(`${PREFIX}/state`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        await ensureDirs(dirs);
        const manifest = await writeWorkspaceManifest(dirs, config);
        send(response, 200, {
          ok: true,
          workspace,
          dirs,
          manifest,
          cli: resolveCli(config.cliPath),
          templates: await listTemplates(dirs),
          creations: await listCreations(dirs),
        });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Import one .pptx as a template package. The bytes are the raw request body; the name rides a header.
  route(`${PREFIX}/import`, (request, response) => {
    void (async () => {
      const url = new URL(request.url, "http://localhost");
      let temp: string | null = null;
      try {
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        await ensureDirs(dirs);
        const cli = resolveCli(config.cliPath);
        if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");

        const name = safeFileName(decodeURIComponent(String(request.headers["x-filename"] ?? "template.pptx")));
        if (!name.toLowerCase().endsWith(".pptx")) throw new Error("只支持 .pptx 文件");
        const bytes = await readBody(request);
        if (bytes.length === 0) throw new Error("文件为空");

        temp = join(dirs.root, `.dsh-ppt-import-${Date.now()}.pptx`);
        await writeFile(temp, bytes);

        const slug = slugify(name.replace(/\.pptx$/i, ""));
        let id = slug;
        let counter = 2;
        while (existsSync(join(dirs.templates, id))) id = `${slug}-${counter++}`;
        const target = join(dirs.templates, id);

        const result = await runCli(cli, ["template", temp, "-o", target, "--name", name.replace(/\.pptx$/i, ""), "--json"], workspace);
        if (!result.ok || !result.json) {
          throw new Error(result.stderr.trim() || `导入失败（退出码 ${result.code}）`);
        }

        const now = new Date().toISOString();
        await writeFile(
          join(target, "meta.json"),
          JSON.stringify(
            {
              id,
              name: name.replace(/\.pptx$/i, ""),
              pages: result.json.pages ?? 0,
              blocks: result.json.blocks ?? 0,
              createdAt: now,
              updatedAt: now,
            },
            null,
            2,
          ),
          "utf8",
        );

        const templates = await listTemplates(dirs);
        send(response, 200, { ok: true, id, template: templates.find((item) => item.id === id) ?? null });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      } finally {
        if (temp) await rm(temp, { force: true }).catch(() => undefined);
      }
    })();
  });

  route(`${PREFIX}/creation`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const body = JSON.parse((await readBody(request)).toString("utf8") || "{}") as {
          templateId?: string;
          name?: string;
        };
        if (!body.templateId) throw new Error("缺少 templateId");
        const dirs = dirsFor(workspace, config);
        await ensureDirs(dirs);
        const creation = await createCreation(dirs, body.templateId, body.name || body.templateId);
        send(response, 200, { ok: true, creation });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  route(`${PREFIX}/export`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const body = JSON.parse((await readBody(request)).toString("utf8") || "{}") as {
          creationId?: string;
          outPath?: string;
        };
        if (!body.creationId) throw new Error("缺少 creationId");
        const dirs = dirsFor(workspace, config);
        const creationDir = inside(dirs.creations, body.creationId);
        if (!creationDir || !existsSync(join(creationDir, "deck", "structure.json"))) {
          throw new Error(`创作不存在：${body.creationId}`);
        }

        const outPath = body.outPath
          ? inside(dirs.root, body.outPath)
          : join(creationDir, `${body.creationId}.pptx`);
        if (!outPath) throw new Error("导出路径必须位于工作区内");

        // All .pptx authoring lives in the C# CLI: it clones source.pptx when the creation has a master
        // and builds the deck from JSON when it does not. Charts are native parts on both paths.
        const cli = resolveCli(config.cliPath);
        if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");

        const result = await runCli(cli, ["pptx", creationDir, "-o", outPath, "--json"], workspace);
        if (!result.ok || !result.json) {
          throw new Error(result.stderr.trim() || `导出失败（退出码 ${result.code}）`);
        }

        await markExported(creationDir, outPath);
        send(response, 200, {
          ok: true,
          path: outPath,
          mode: result.json.mode ?? "cloned",
          pages: result.json.pages ?? 0,
          texts: result.json.texts ?? 0,
          images: result.json.images ?? 0,
          charts: result.json.charts ?? 0,
          warnings: result.json.warnings ?? [],
        });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Reveal an exported file in Explorer/Finder. The web page cannot do it, so the host does; only
  // paths inside the workspace are accepted.
  route(`${PREFIX}/reveal`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const target = inside(dirs.root, url.searchParams.get("path") ?? "");
        if (!target) throw new Error("路径必须位于工作区内");
        if (!existsSync(target)) throw new Error("文件不存在，可能已被移动或删除");
        revealInFileManager(target);
        send(response, 200, { ok: true, path: target });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // "Ask AI to edit this page": inject the prepared prompt into the current Session.
  route(`${PREFIX}/ask`, (request, response) => {
    void (async () => {
      try {
        const body = JSON.parse((await readBody(request)).toString("utf8") || "{}") as {
          sessionId?: string;
          prompt?: string;
        };
        if (!body.prompt) throw new Error("缺少 prompt");
        const agents = ctx.get?.("agents") as { get?: (id: string) => any } | undefined;
        const agent = body.sessionId ? agents?.get?.(body.sessionId) : undefined;
        if (!agent) {
          send(response, 200, { ok: false, fallback: body.prompt, message: "当前会话不可注入，已返回提示词" });
          return;
        }
        agent.inject?.({ prompt: body.prompt });
        agent.followup?.();
        send(response, 200, { ok: true });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Pages of one creation's deck, for the read-only preview list.
  route(`${PREFIX}/deck`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const creationId = url.searchParams.get("creationId") ?? "";
        const creationDir = inside(dirs.creations, creationId);
        if (!creationDir || !existsSync(join(creationDir, "deck", "structure.json"))) {
          throw new Error(`创作不存在：${creationId}`);
        }
        const { readFile } = await import("node:fs/promises");
        const index = JSON.parse(await readFile(join(creationDir, "deck", "structure.json"), "utf8")) as {
          pages?: Array<Record<string, unknown>>;
        };
        const rows = Array.isArray(index.pages) ? index.pages : [];
        const pages: Array<Record<string, unknown>> = [];
        for (const row of rows.slice(0, 200)) {
          const file = join(creationDir, "deck", String(row.file ?? ""));
          let blocks = 0;
          const texts: string[] = [];
          try {
            const page = JSON.parse(await readFile(file, "utf8")) as {
              blocks?: Array<{ content?: Array<Record<string, unknown>> }>;
            };
            blocks = Array.isArray(page.blocks) ? page.blocks.length : 0;
            for (const block of page.blocks ?? []) {
              for (const layer of block.content ?? []) {
                const shorthand = typeof layer.text === "string" ? layer.text : "";
                const runs = Array.isArray(layer.paras)
                  ? (layer.paras as Array<{ runs?: Array<{ text?: string }> }>)
                      .flatMap((paragraph) => (paragraph.runs ?? []).map((run) => run.text ?? ""))
                      .join("")
                  : "";
                const value = (shorthand || runs).trim();
                if (value !== "") texts.push(value);
              }
              if (texts.length >= 3) break;
            }
          } catch {
            // unreadable page: keep the row with zero blocks
          }
          pages.push({
            index: row.index ?? pages.length + 1,
            title: row.title ?? "",
            blocks,
            fact: row.fact ?? 0,
            design: row.design ?? 0,
            texts: texts.slice(0, 3),
          });
        }
        send(response, 200, { ok: true, pages });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Delete a template or a creation directory.
  route(`${PREFIX}/delete`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const kind = url.searchParams.get("kind");
        const id = url.searchParams.get("id") ?? "";
        const root = kind === "template" ? dirs.templates : dirs.creations;
        const target = inside(root, id);
        if (!target || !existsSync(target)) throw new Error("目标不存在");
        await rm(target, { recursive: true, force: true });
        send(response, 200, { ok: true });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Version check against the repository's latest GitHub release.
  route(`${PREFIX}/update`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        send(response, 200, await checkForUpdate(url.searchParams.get("force") === "1"));
      } catch (error) {
        send(response, 200, { ok: false, current: "0.0.0", message: messageOf(error) });
      }
    })();
  });

  // First-page cover of a template/creation, rendered to an SVG data URL.
  route(`${PREFIX}/cover`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const creation = url.searchParams.get("kind") === "creation";
        const id = url.searchParams.get("id") ?? "";
        const root = creation ? dirs.creations : dirs.templates;
        const target = inside(root, id);
        if (!target) throw new Error("非法路径");
        const deckDir = creation ? join(target, "deck") : target;
        const page = Number(url.searchParams.get("page") ?? "1");
        const cover = await readCover(deckDir, Number.isFinite(page) ? page : 1);
        send(response, 200, cover);
      } catch (error) {
        send(response, 200, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Directory browser for the "change path" modal: folders under the workspace only.
  route(`${PREFIX}/browse`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const relativePath = (url.searchParams.get("path") ?? "").replace(/^[\\/]+/, "");
        const target = relativePath === "" ? workspace : inside(workspace, relativePath);
        if (!target || !existsSync(target)) throw new Error("目录不存在");

        const { readdir } = await import("node:fs/promises");
        const entries = [];
        for (const entry of await readdir(target, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const childPath = relativePath === "" ? entry.name : `${relativePath}/${entry.name}`;
          let count = 0;
          try {
            count = (await readdir(join(target, entry.name))).length;
          } catch {
            // unreadable folder: keep it with zero children
          }
          entries.push({ name: entry.name, path: childPath, count });
        }
        entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));

        const parent = relativePath === "" ? null : relativePath.includes("/") ? relativePath.slice(0, relativePath.lastIndexOf("/")) : "";
        send(response, 200, { ok: true, root: workspace, current: relativePath, parent, entries });
      } catch (error) {
        send(response, 200, { ok: false, root: "", current: "", parent: null, entries: [], message: messageOf(error) });
      }
    })();
  });

  // Deck document for the embedded workspace (assemble on read, split on write).
  route(`${PREFIX}/template/structure`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const creation = url.searchParams.get("kind") === "creation";
        const id = url.searchParams.get("id") ?? "";
        const root = creation ? dirs.creations : dirs.templates;
        const target = inside(root, id);
        if (!target || !existsSync(target)) throw new Error("模板不存在");
        const deckDir = creation ? join(target, "deck") : target;

        if (request.method === "PUT") {
          const deck = JSON.parse((await readBody(request)).toString("utf8"));
          await writeDeckDocument(deckDir, deck);
          send(response, 200, { ok: true });
          return;
        }

        send(response, 200, await readDeckDocument(deckDir));
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Media parts of the embedded workspace: read by file name, write new uploads.
  route(`${PREFIX}/template/media`, (request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url, "http://localhost");
        const workspace = requireWorkspace(url);
        const dirs = dirsFor(workspace, config);
        const creation = url.searchParams.get("kind") === "creation";
        const id = url.searchParams.get("id") ?? "";
        const root = creation ? dirs.creations : dirs.templates;
        const target = inside(root, id);
        if (!target || !existsSync(target)) throw new Error("模板不存在");
        const deckDir = creation ? join(target, "deck") : target;

        if (request.method === "POST") {
          const name = decodeURIComponent(String(request.headers["x-filename"] ?? ""));
          if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw new Error("非法文件名");
          const bytes = await readBody(request);
          await saveMediaBytes(deckDir, name, bytes);
          const extension = name.toLowerCase().split(".").pop() ?? "";
          const kind = ["mp4", "webm", "mov", "m4v"].includes(extension) ? "video" : "image";
          send(response, 200, { file: name, size: bytes.length, kind });
          return;
        }

        const file = url.searchParams.get("file") ?? "";
        if (!/^[a-zA-Z0-9._-]+$/.test(file)) throw new Error("非法文件名");
        const path = resolveMediaFile(deckDir, file);
        if (!path) {
          response.writeHead(404);
          response.end();
          return;
        }
        const extension = file.toLowerCase().split(".").pop() ?? "";
        const type =
          extension === "png" ? "image/png" : extension === "svg" ? "image/svg+xml" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : extension === "mp4" ? "video/mp4" : "image/jpeg";
        const bytes = await readFile(path);
        response.writeHead(200, { "content-type": type, "cache-control": "no-store" });
        response.end(bytes);
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  // Effect catalog for the ribbon/animation panel (same shape the web API serves).
  route(`${PREFIX}/effects`, (_request, response) => {
    void (async () => {
      try {
        const readJson = async (name: string) => JSON.parse(await readFile(join(RESOURCES, "dbjson", name), "utf8")) as { spec?: string; effects?: Array<Record<string, any>> };
        const animationsDoc = await readJson("animations.effects.json");
        const visualDoc = await readJson("visual.effects.json");
        const animations = (animationsDoc.effects ?? []).filter((effect) => effect.kind !== "transition");
        const transitions = (animationsDoc.effects ?? []).filter((effect) => effect.kind === "transition");
        send(response, 200, { spec: animationsDoc.spec ?? "pptx-effects/2", animations, transitions, visual: visualDoc.effects ?? [] });
      } catch (error) {
        send(response, 404, { ok: false, message: messageOf(error) });
      }
    })();
  });

  route(`${PREFIX}/settings`, (request, response) => {
    void (async () => {
      if (request.method === "GET") {
        send(response, 200, { ok: true, config });
        return;
      }
      try {
        const url = new URL(request.url, "http://localhost");
        const requestedWorkspace = url.searchParams.get("workspace");
        const patch = JSON.parse((await readBody(request)).toString("utf8") || "{}") as PluginConfig;
        const entry = ctx.fiber?.entry;
        const editor = ctx.get?.("configEditor");
        if (!entry || !editor?.edit) {
          Object.assign(config, patch);
          send(response, 200, { ok: true, config, warning: "配置未能持久化（缺少 configEditor），仅本次生效" });
          return;
        }
        const next = await editor.edit(entry, (current: PluginConfig) => ({ ...current, ...patch }));
        Object.assign(config, next ?? patch);
        if (requestedWorkspace) {
          await writeWorkspaceManifest(dirsFor(requestedWorkspace, config), config);
        }
        send(response, 200, { ok: true, config });
      } catch (error) {
        send(response, 400, { ok: false, message: messageOf(error) });
      }
    })();
  });

  return disposers;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
