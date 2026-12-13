import { existsSync, readdirSync, statSync } from "node:fs";
import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";


export interface Dirs {
  root: string;
  templates: string;
  creations: string;
}

export interface TemplateInfo {
  id: string;
  name: string;
  pages: number;
  bytes: number;
  updatedAt: string;
  source: boolean;
}

export interface CreationInfo {
  id: string;
  name: string;
  templateId: string | null;
  status: "draft" | "exported";
  pages: number;
  updatedAt: string;
  exportPath: string | null;
}

export function dirsFor(workspace: string, config: { templatesDir?: string; creationsDir?: string }): Dirs {
  const root = resolve(workspace);
  return {
    root,
    templates: resolve(root, config.templatesDir || "dsh-ppt-out/templates"),
    creations: resolve(root, config.creationsDir || "dsh-ppt-out/creations"),
  };
}

/** Rejects a path that would leave its root (including symlink-free `..` tricks). */
export function inside(root: string, candidate: string): string | null {
  const target = resolve(root, candidate);
  const rel = relative(root, target);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) return target;
  return null;
}

export async function ensureDirs(dirs: Dirs): Promise<void> {
  await mkdir(dirs.templates, { recursive: true });
  await mkdir(dirs.creations, { recursive: true });
}

/**
 * Caches the resolved directories for this workspace so agents and skills can read the real
 * template/creation paths instead of hardcoding a convention.
 */
export async function writeWorkspaceManifest(
  dirs: Dirs,
  config: { templatesDir?: string; creationsDir?: string },
): Promise<string> {
  const manifest = join(dirs.root, ".dsh-ppt", "dirs.json");
  await mkdir(dirname(manifest), { recursive: true });
  await writeFile(
    manifest,
    JSON.stringify(
      {
        format: "dsh-ppt/workspace",
        workspace: dirs.root,
        root: join(dirs.root, "dsh-ppt-out"),
        templates: dirs.templates,
        creations: dirs.creations,
        templatesDir: config.templatesDir || "dsh-ppt-out/templates",
        creationsDir: config.creationsDir || "dsh-ppt-out/creations",
        manifest,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );
  return manifest;
}

export async function directorySize(path: string): Promise<number> {
  let total = 0;
  const stack = [path];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        try {
          total += (await stat(full)).size;
        } catch {
          // ignore vanished files
        }
      }
    }
  }
  return total;
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")) as T;
  } catch {
    return null;
  }
}

export async function listTemplates(dirs: Dirs): Promise<TemplateInfo[]> {
  const result: TemplateInfo[] = [];
  let entries;
  try {
    entries = await readdir(dirs.templates, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = join(dirs.templates, entry.name);
    if (!existsSync(join(dir, "structure.json"))) continue;
    const meta = await readJson<Record<string, unknown>>(join(dir, "meta.json"));
    const index = await readJson<{ pages?: unknown[]; blocks?: number }>(join(dir, "structure.json"));
    result.push({
      id: entry.name,
      name: typeof meta?.name === "string" ? meta.name : entry.name,
      pages: Array.isArray(index?.pages) ? index.pages.length : 0,
      bytes: await directorySize(dir),
      updatedAt: statSync(dir).mtime.toISOString(),
      source: existsSync(join(dir, "source.pptx")),
    });
  }
  result.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return result;
}

export async function listCreations(dirs: Dirs): Promise<CreationInfo[]> {
  const result: CreationInfo[] = [];
  let entries;
  try {
    entries = await readdir(dirs.creations, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = join(dirs.creations, entry.name);
    if (!existsSync(join(dir, "deck", "structure.json"))) continue;
    const meta = await readJson<Record<string, unknown>>(join(dir, "meta.json"));
    const index = await readJson<{ pages?: unknown[] }>(join(dir, "deck", "structure.json"));
    result.push({
      id: entry.name,
      name: typeof meta?.name === "string" ? meta.name : entry.name,
      templateId: typeof meta?.templateId === "string" ? meta.templateId : null,
      status: meta?.status === "exported" ? "exported" : "draft",
      pages: Array.isArray(index?.pages) ? index.pages.length : 0,
      updatedAt: statSync(dir).mtime.toISOString(),
      exportPath: typeof meta?.exportPath === "string" ? meta.exportPath : null,
    });
  }
  result.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return result;
}

export function slugify(name: string): string {
  const slug = name
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length === 0 ? "deck" : slug;
}

/** Creates `creations/<id>/deck` from a template package and writes its meta. */
export async function createCreation(
  dirs: Dirs,
  templateId: string,
  name: string,
): Promise<CreationInfo> {
  const templateDir = inside(dirs.templates, templateId);
  if (!templateDir || !existsSync(join(templateDir, "structure.json"))) {
    throw new Error(`模板不存在：${templateId}`);
  }

  const slug = slugify(name);
  let id = slug;
  let counter = 2;
  while (existsSync(join(dirs.creations, id))) {
    id = `${slug}-${counter++}`;
  }

  const target = join(dirs.creations, id);
  await mkdir(join(target, "deck"), { recursive: true });
  await cp(templateDir, join(target, "deck"), { recursive: true });
  const templateMeta = await readJson<Record<string, unknown>>(join(templateDir, "meta.json"));
  const now = new Date().toISOString();
  const index = await readJson<{ pages?: unknown[] }>(join(target, "deck", "structure.json"));
  await writeFile(
    join(target, "meta.json"),
    JSON.stringify(
      {
        id,
        name,
        templateId,
        templateName: typeof templateMeta?.name === "string" ? templateMeta.name : templateId,
        status: "draft",
        pages: Array.isArray(index?.pages) ? index.pages.length : 0,
        createdAt: now,
        updatedAt: now,
      },
      null,
      2,
    ),
    "utf8",
  );

  return {
    id,
    name,
    templateId,
    status: "draft",
    pages: Array.isArray(index?.pages) ? index.pages.length : 0,
    updatedAt: now,
    exportPath: null,
  };
}

export async function markExported(creationDir: string, exportPath: string): Promise<void> {
  const metaPath = join(creationDir, "meta.json");
  const meta = (await readJson<Record<string, unknown>>(metaPath)) ?? {};
  meta.status = "exported";
  meta.exportPath = exportPath;
  meta.updatedAt = new Date().toISOString();
  await writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
}

export function safeFileName(name: string): string {
  return basename(name).replace(/[\\/:*?"<>|]+/g, "-");
}
