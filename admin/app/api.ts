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

export interface DshPptState {
  ok: boolean;
  workspace: string;
  dirs: { root: string; templates: string; creations: string };
  cli: string | null;
  templates: TemplateInfo[];
  creations: CreationInfo[];
}

const BASE = "/dsh-ppt/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !body) {
    throw new Error(body?.message ?? `请求失败（HTTP ${response.status}）`);
  }
  return body;
}

export function loadState(workspace: string): Promise<DshPptState> {
  return request<DshPptState>(`${BASE}/state?workspace=${encodeURIComponent(workspace)}`, {
    cache: "no-store",
  });
}

export async function importPptx(workspace: string, file: File) {
  return request<{ ok: boolean; id: string }>(
    `${BASE}/import?workspace=${encodeURIComponent(workspace)}`,
    {
      method: "POST",
      headers: { "x-filename": encodeURIComponent(file.name) },
      body: file,
    },
  );
}

export function createCreation(workspace: string, templateId: string, name: string) {
  return request<{ ok: boolean; creation: CreationInfo }>(`${BASE}/creation?workspace=${encodeURIComponent(workspace)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspace, templateId, name }),
  });
}

export function exportCreation(workspace: string, creationId: string, outPath?: string) {
  return request<{ ok: boolean; path: string; pages: number; warnings: string[] }>(`${BASE}/export?workspace=${encodeURIComponent(workspace)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspace, creationId, outPath }),
  });
}

/** Opens the exported file's folder in Explorer/Finder (the host launches it, the browser cannot). */
export function revealExport(workspace: string, path: string) {
  return request<{ ok: boolean; path: string }>(
    `${BASE}/reveal?workspace=${encodeURIComponent(workspace)}&path=${encodeURIComponent(path)}`,
    { method: "POST" },
  );
}

export function askAgent(sessionId: string | undefined, prompt: string) {
  return request<{ ok: boolean; fallback?: string; message?: string }>(`${BASE}/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, prompt }),
  });
}

export function loadSettings(): Promise<{ ok: boolean; config: Record<string, string> }> {
  return request(`${BASE}/settings`);
}

export function saveSettings(patch: Record<string, string>, workspace?: string) {
  const query = workspace ? `?workspace=${encodeURIComponent(workspace)}` : "";
  return request<{ ok: boolean; config: Record<string, string>; warning?: string }>(`${BASE}/settings${query}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function deleteItem(workspace: string, kind: "template" | "creation", id: string) {
  return request<{ ok: boolean }>(
    `${BASE}/delete?workspace=${encodeURIComponent(workspace)}&kind=${kind}&id=${encodeURIComponent(id)}`,
    { method: "POST" },
  );
}

export interface DeckPage {
  index: number;
  title: string;
  blocks: number;
  fact: number;
  design: number;
  texts: string[];
}

export function loadDeck(workspace: string, creationId: string) {
  return request<{ ok: boolean; pages: DeckPage[] }>(
    `${BASE}/deck?workspace=${encodeURIComponent(workspace)}&creationId=${encodeURIComponent(creationId)}`,
    { cache: "no-store" },
  );
}

export interface CoverBlock {
  frame?: { x?: number; y?: number; w?: number; h?: number; rot?: number };
  geom?: { kind?: string; prst?: string };
  fill?: { kind?: string; color?: string; src?: string; stops?: Array<{ color?: string; offset?: number }> };
  alpha?: number;
  content?: Array<{ type?: string; src?: string; text?: string; paras?: Array<{ runs?: Array<{ text?: string; type?: string }> }>; style?: Record<string, any> }>;
}

export interface CoverPayload {
  ok: boolean;
  canvas: { w: number; h: number };
  blocks: CoverBlock[];
  assets: Record<string, string>;
  message?: string;
}

/** First-page cover of a template or creation: page JSON plus the images it references. */
export function loadCover(workspace: string, kind: "template" | "creation", id: string, page = 1): Promise<CoverPayload> {
  return request<CoverPayload>(
    `${BASE}/cover?workspace=${encodeURIComponent(workspace)}&kind=${kind}&id=${encodeURIComponent(id)}&page=${page}`,
    { cache: "no-store" },
  );
}

export interface UpdateInfo {
  ok: boolean;
  current: string;
  latest?: string;
  updateAvailable?: boolean;
  url?: string;
  name?: string;
  publishedAt?: string;
  message?: string;
}

/** Compares the local plugin version with the repository's latest GitHub release. */
export function checkUpdate(force = false): Promise<UpdateInfo> {
  return request<UpdateInfo>(`${BASE}/update?force=${force ? "1" : "0"}`, { cache: "no-store" });
}

export interface BrowseEntry {
  name: string;
  path: string;
  count: number;
}

export interface BrowseResult {
  ok: boolean;
  root: string;
  current: string;
  parent: string | null;
  entries: BrowseEntry[];
  message?: string;
}

/** Lists folders under the workspace for the "change path" modal. */
export function browse(workspace: string, path = ""): Promise<BrowseResult> {
  return request<BrowseResult>(
    `${BASE}/browse?workspace=${encodeURIComponent(workspace)}&path=${encodeURIComponent(path)}`,
    { cache: "no-store" },
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
