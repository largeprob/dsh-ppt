import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

export interface CoverPayload {
  ok: boolean;
  canvas: { w: number; h: number };
  blocks: unknown[];
  assets: Record<string, string>;
  message?: string;
}

/**
 * Reads the first page of a deck plus the images it references, so the panel can draw the cover
 * with ordinary DOM instead of nested SVG.
 */
export async function readCover(deckDir: string, pageNumber = 1): Promise<CoverPayload> {
  const empty = { w: 1920, h: 1080 };
  const structurePath = join(deckDir, "structure.json");
  if (!existsSync(structurePath)) return { ok: false, canvas: empty, blocks: [], assets: {}, message: "缺少 structure.json" };

  const structure = JSON.parse(await readFile(structurePath, "utf8")) as {
    canvas?: { w?: number; h?: number };
    pages?: Array<{ file?: string }>;
  };
  const canvas = { w: Math.round(structure.canvas?.w ?? 1920), h: Math.round(structure.canvas?.h ?? 1080) };
  const pageRow = structure.pages?.[Math.max(0, pageNumber - 1)] ?? structure.pages?.[0];
  const pageFile = pageRow?.file;
  if (!pageFile) return { ok: false, canvas, blocks: [], assets: {}, message: "没有页面" };

  const page = JSON.parse(await readFile(join(deckDir, pageFile), "utf8")) as { blocks?: unknown[] };
  const blocks = Array.isArray(page.blocks) ? page.blocks : [];

  const assets: Record<string, string> = {};
  for (const src of collectSources(blocks)) {
    const data = await mediaDataUrl(deckDir, src);
    if (data) assets[src] = data;
  }

  return { ok: true, canvas, blocks, assets };
}

function collectSources(blocks: unknown[]): string[] {
  const names = new Set<string>();
  for (const raw of blocks) {
    const block = raw as Record<string, any>;
    if (typeof block.fill?.src === "string") names.add(block.fill.src);
    for (const layer of Array.isArray(block.content) ? block.content : []) {
      if (typeof layer?.src === "string") names.add(layer.src);
    }
  }
  return [...names];
}

async function mediaDataUrl(deckDir: string, src: string): Promise<string | null> {
  const name = src.split(/[\\/]/).pop() ?? src;
  for (const folder of ["assets/design", "media", "."]) {
    const file = join(deckDir, folder, name);
    if (!existsSync(file)) continue;
    const extension = extname(name).toLowerCase();
    const mime =
      extension === ".png"
        ? "image/png"
        : extension === ".svg"
          ? "image/svg+xml"
          : extension === ".webp"
            ? "image/webp"
            : extension === ".gif"
              ? "image/gif"
              : "image/jpeg";
    const bytes = await readFile(file);
    if (bytes.length > 1_500_000) continue;
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }
  return null;
}
