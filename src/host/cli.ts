import { spawn } from "node:child_process";
import { chmodSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface CliResult {
  ok: boolean;
  json: Record<string, unknown> | null;
  stdout: string;
  stderr: string;
  code: number;
}

/**
 * .NET runtime identifier for this host.
 *
 * `process.platform` says `darwin`, while .NET publishes macOS binaries under `osx-*`; the bundled
 * directories follow the .NET RID so one name works everywhere.
 */
export function hostRid(): string {
  if (process.platform === "win32") return process.arch === "arm64" ? "win-arm64" : "win-x64";
  if (process.platform === "darwin") return `osx-${process.arch === "arm64" ? "arm64" : "x64"}`;
  return `${process.platform}-${process.arch}`;
}

/** macOS Gatekeeper keeps a downloaded binary's quarantine flag; strip it when Node can. */
function unblock(binary: string): void {
  if (process.platform !== "darwin") return;
  try {
    spawn("xattr", ["-d", "com.apple.quarantine", binary], { stdio: "ignore", detached: true }).unref();
  } catch {
    // xattr is optional; an unquarantined binary needs it not
  }
}

/** Absolute path of the compiled CLI: explicit setting, bundled binary, then PATH. */
export function resolveCli(configured?: string): string | null {
  if (configured && configured.trim() !== "") return configured.trim();
  const env = process.env.DSH_PPT_CLI;
  if (env && env.trim() !== "" && existsSync(env.trim())) return env.trim();

  const here = dirname(fileURLToPath(import.meta.url));
  const rid = hostRid();
  const exe = process.platform === "win32" ? "pptx2html.exe" : "pptx2html";
  const candidates = [
    join(here, "..", "bundled-bin", rid, exe),
    join(here, "..", "..", "bundled-bin", rid, exe),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) return null;

  // npm tarballs and git checkouts do not always preserve the executable bit.
  if (process.platform !== "win32") {
    try {
      if ((statSync(found).mode & 0o111) === 0) chmodSync(found, 0o755);
    } catch {
      // read-only installation: spawn will report EACCES with its own message
    }
    unblock(found);
  }
  return found;
}

/** Runs one CLI command and returns its JSON payload (the CLI is always called with `--json`). */
export function runCli(binary: string, args: string[], cwd: string, timeoutMs = 10 * 60 * 1000): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`CLI timeout after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let json: Record<string, unknown> | null = null;
      const start = stdout.indexOf("{");
      if (start >= 0) {
        try {
          json = JSON.parse(stdout.slice(start)) as Record<string, unknown>;
        } catch {
          json = null;
        }
      }
      resolve({ ok: code === 0, json, stdout, stderr, code: code ?? -1 });
    });
  });
}