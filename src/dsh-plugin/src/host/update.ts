import { compareSemver, localVersion } from "./version.js";

export interface UpdateResult {
  ok: boolean;
  current: string;
  latest?: string;
  updateAvailable?: boolean;
  url?: string;
  name?: string;
  publishedAt?: string;
  message?: string;
}

const RELEASES = "https://api.github.com/repos/largeprob/dsh-ppt/releases/latest";
const TIMEOUT_MS = 8_000;
const CACHE_MS = 10 * 60 * 1000;

let cached: { at: number; result: UpdateResult } | null = null;

/** Compares the local version with the repository's latest GitHub release. */
export async function checkForUpdate(force: boolean): Promise<UpdateResult> {
  const current = localVersion();
  if (!force && cached && Date.now() - cached.at < CACHE_MS) {
    return cached.result;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let result: UpdateResult;
  try {
    const response = await fetch(RELEASES, {
      signal: controller.signal,
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": `dsh-ppt/${current}`,
      },
    });

    if (response.status === 404) {
      result = { ok: false, current, message: "仓库还没有发布 Release" };
    } else if (!response.ok) {
      result = { ok: false, current, message: `GitHub 返回 HTTP ${response.status}` };
    } else {
      const body = (await response.json()) as {
        tag_name?: string;
        html_url?: string;
        name?: string;
        published_at?: string;
      };
      const latest = (body.tag_name ?? "").trim();
      if (latest === "") {
        result = { ok: false, current, message: "Release 缺少 tag_name" };
      } else {
        result = {
          ok: true,
          current,
          latest,
          updateAvailable: compareSemver(latest, current) > 0,
          url: body.html_url,
          name: body.name,
          publishedAt: body.published_at,
        };
      }
    }
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    result = { ok: false, current, message: aborted ? "请求超时（8s）" : "无法连接 GitHub" };
  } finally {
    clearTimeout(timer);
  }

  cached = { at: Date.now(), result };
  return result;
}
