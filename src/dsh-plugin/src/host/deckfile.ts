import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Reads a template/creation deck as one `pptx-deck/2` document (index + pages are assembled). */
const parseJson = (text: string): any => JSON.parse(text.replace(/^\uFEFF/, ""));

export async function readDeckDocument(deckDir: string): Promise<Record<string, any>> {
  const structure = parseJson(await readFile(join(deckDir, "structure.json"), "utf8")) as Record<string, any>;
  if (structure.format !== "pptx-deck/2-index") return structure;

  const pages: unknown[] = [];
  for (const row of Array.isArray(structure.pages) ? structure.pages : []) {
    const file = typeof row?.file === "string" ? row.file : "";
    if (!file) continue;
    pages.push(parseJson(await readFile(join(deckDir, file), "utf8")));
  }
  return { format: "pptx-deck/2", canvas: structure.canvas, pages };
}

/** Writes a full deck document back as the split index + one JSON per page. */
export async function writeDeckDocument(deckDir: string, deck: Record<string, any>): Promise<void> {
  const slidesDir = join(deckDir, "slides");
  await mkdir(slidesDir, { recursive: true });

  const previous = existsSync(join(deckDir, "structure.json"))
    ? (parseJson(await readFile(join(deckDir, "structure.json"), "utf8")) as Record<string, any>)
    : null;
  const previousRows = new Map<number, Record<string, any>>(
    (Array.isArray(previous?.pages) ? previous.pages : []).map((row: Record<string, any>) => [Number(row.index), row]),
  );

  const pages = Array.isArray(deck.pages) ? (deck.pages as Array<Record<string, any>>) : [];
  const rows: Array<Record<string, unknown>> = [];
  let blocks = 0;

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index] ?? {};
    const file = `slides/${String(index + 1).padStart(2, "0")}.json`;
    await writeFile(join(deckDir, file), JSON.stringify(page, null, 1), "utf8");

    const count = Array.isArray(page.blocks) ? page.blocks.length : 0;
    const before = previousRows.get(index + 1);
    const fact = Number(before?.fact ?? 0);
    rows.push({
      index: index + 1,
      title: typeof page.name === "string" ? page.name : String(before?.title ?? ""),
      file,
      blocks: count,
      fact,
      design: Math.max(0, count - fact),
    });
    blocks += count;
  }

  await writeFile(
    join(deckDir, "structure.json"),
    JSON.stringify({ format: "pptx-deck/2-index", canvas: deck.canvas, blocks, pages: rows }, null, 1),
    "utf8",
  );

  const metaPath = join(deckDir, "meta.json");
  if (existsSync(metaPath)) {
    const meta = parseJson(await readFile(metaPath, "utf8")) as Record<string, any>;
    meta.pages = pages.length;
    meta.updatedAt = new Date().toISOString();
    await writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
  }
}

/** Saves one uploaded media part into the deck's `media/` folder. */
export async function saveMediaBytes(deckDir: string, fileName: string, bytes: Buffer): Promise<void> {
  const mediaDir = join(deckDir, "media");
  await mkdir(mediaDir, { recursive: true });
  await writeFile(join(mediaDir, fileName), bytes);
}

/** Resolves a media part by name, preferring the deck's own `media/` over bundled decoration assets. */
export function resolveMediaFile(deckDir: string, fileName: string): string | null {
  for (const folder of ["media", "assets/design"]) {
    const file = join(deckDir, folder, fileName);
    if (existsSync(file)) return file;
  }
  return null;
}