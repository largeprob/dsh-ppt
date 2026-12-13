import type { FontRef, FontSpec } from "./structure";

export type FontLoadState = {
  total: number;
  loaded: number;
  failed: string[];
};

const CJK_FALLBACK = `"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`;

/**
 * CSS font-family stack for a v2 font reference: a plain string, or the per-script object
 * (`latin` / `ea` / `cs`) the importer writes when a run uses a different East-Asian face.
 * Chinese glyphs fall through to `ea`, Latin ones use `latin`, so both stay on the intended face.
 */
export function fontStack(font: FontSpec | null | undefined): string {
  const families: string[] = [];
  if (typeof font === "string") {
    if (font.trim().length > 0) families.push(font.trim());
  } else if (font) {
    for (const name of [font.latin, font.ea, font.cs]) {
      if (typeof name === "string" && name.trim().length > 0) families.push(name.trim());
    }
  }

  const unique = Array.from(new Set(families)).map((name) => `"${name.replace(/"/g, '\\"')}"`);
  return unique.length > 0 ? `${unique.join(", ")}, ${CJK_FALLBACK}` : CJK_FALLBACK;
}

/**
 * Registers every embedded font as a document-level FontFace so the browser
 * renders the deck with the exact glyphs PowerPoint used. Any face that fails
 * is silently skipped: the fallback stack keeps the layout readable.
 */
export async function loadDeckFonts(
  deckId: string,
  fonts: FontRef[],
  onProgress?: (state: FontLoadState) => void,
): Promise<FontLoadState> {
  const state: FontLoadState = { total: fonts.length, loaded: 0, failed: [] };
  if (fonts.length === 0) {
    onProgress?.(state);
    return state;
  }

  const tasks = fonts.map(async (font) => {
    const file = encodeURIComponent(font.file);
    const url = `/api/decks/${encodeURIComponent(deckId)}/fonts/${file}`;
    const weight = String(font.weight || 400);

    try {
      const face = new FontFace(font.family, `url("${url}")`, {
        weight,
        style: "normal",
      });
      await face.load();
      document.fonts.add(face);
      state.loaded += 1;
    } catch {
      state.failed.push(font.family);
    }

    // "字由点字典黑 Bold" is a separate family in the PPTX; aliasing the base
    // name at weight 700 keeps `<b>` runs and explicit bold runs on the right file.
    if (/\sBold$/i.test(font.family)) {
      const base = font.family.replace(/\sBold$/i, "");
      try {
        const face = new FontFace(base, `url("${url}")`, { weight: "700", style: "normal" });
        await face.load();
        document.fonts.add(face);
      } catch {
        state.failed.push(base);
      }
    }

    onProgress?.({ ...state });
  });

  await Promise.all(tasks);
  await document.fonts.ready;
  onProgress?.({ ...state });
  return state;
}