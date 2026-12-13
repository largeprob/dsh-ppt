import { DECK_FORMAT, type Deck } from "./structure";

/** Thin fetch wrappers for the embedded workspace (template/creation decks inside the plugin). */

let currentWorkspace = "";
let currentKind: "template" | "creation" = "template";

export function configureWorkspace(workspace: string, kind: "template" | "creation" = "template"): void {
  currentWorkspace = workspace;
  currentKind = kind;
}

const kindQuery = (): string => (currentKind === "creation" ? "&kind=creation" : "");

const DECK_BASE = "/dsh-ppt/api/template";
const scoped = (id: string, extra = ""): string =>
  `${DECK_BASE}${extra}?workspace=${encodeURIComponent(currentWorkspace)}&id=${encodeURIComponent(id)}`;

async function ensureOk(response: Response, fallback: string): Promise<void> {
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new Error(body?.message ?? `${fallback}（HTTP ${response.status}）`);
}

export function readDeck(raw: unknown): Deck {
  if (!raw || typeof raw !== "object") {
    throw new Error("结构数据不是 JSON 对象");
  }
  const deck = raw as Partial<Deck> & { format?: unknown };
  if (deck.format !== DECK_FORMAT) {
    throw new Error(`不支持的结构格式 “${String(deck.format)}”，需要 ${DECK_FORMAT}`);
  }
  const canvas = deck.canvas;
  if (!canvas || typeof canvas !== "object" || !Number.isFinite(canvas.w) || !Number.isFinite(canvas.h)) {
    throw new Error("结构缺少 canvas.w / canvas.h");
  }
  if (!Array.isArray(deck.pages)) {
    throw new Error("结构缺少 pages");
  }
  const broken = deck.pages.findIndex((page) => !page || !Array.isArray(page.blocks));
  if (broken >= 0) {
    throw new Error(`第 ${broken + 1} 页缺少 blocks 数组`);
  }
  return deck as Deck;
}

export async function loadStructure(deckId: string): Promise<Deck> {
  const response = await fetch(`${DECK_BASE}/structure?workspace=${encodeURIComponent(currentWorkspace)}&id=${encodeURIComponent(deckId)}${kindQuery()}`);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `加载失败（HTTP ${response.status}）`);
  }
  return readDeck(await response.json().catch(() => null));
}

export async function saveStructure(deckId: string, deck: Deck): Promise<void> {
  const response = await fetch(`${DECK_BASE}/structure?workspace=${encodeURIComponent(currentWorkspace)}&id=${encodeURIComponent(deckId)}${kindQuery()}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(deck),
  });
  await ensureOk(response, "保存失败");
}

/** The effect catalogue (definitions + defaults); callers fall back to the built-in mirror on failure. */
export async function loadEffects(): Promise<unknown> {
  const response = await fetch("/dsh-ppt/api/effects");
  if (!response.ok) return null;
  return response.json().catch(() => null);
}

export type UploadedMedia = { file: string; kind: "image" | "video"; size: number };

export async function uploadMedia(deckId: string, file: File): Promise<UploadedMedia> {
  const response = await fetch(`${DECK_BASE}/media?workspace=${encodeURIComponent(currentWorkspace)}&id=${encodeURIComponent(deckId)}${kindQuery()}`, {
    method: "POST",
    headers: { "x-filename": encodeURIComponent(file.name) },
    body: file,
  });
  await ensureOk(response, "上传失败");
  return (await response.json()) as UploadedMedia;
}

/** Natural pixel size of an image file (needed to keep inserted pictures proportional). */
export function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth || 1, height: image.naturalHeight || 1 });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法读取图片尺寸"));
    };
    image.src = url;
  });
}

void scoped;