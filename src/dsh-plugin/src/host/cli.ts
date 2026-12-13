import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface CliResult {
  ok: boolean;
  json: Record<string, unknown> | null;
  stdout: string;
  stderr: string;
  code: number;
}

/** Absolute path of the compiled CLI: explicit setting, bundled binary, then PATH. */
export function resolveCli(configured?: string): string | null {
  if (configured && configured.trim() !== "") return configured.trim();
  const here = dirname(fileURLToPath(import.meta.url));
  const platform = process.platform === "win32" ? "win-x64" : `${process.platform}-${process.arch}`;
  const exe = process.platform === "win32" ? "pptx2html.exe" : "pptx2html";
  const candidates = [
    join(here, "..", "bundled-bin", platform, exe),
    join(here, "..", "..", "bundled-bin", platform, exe),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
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
