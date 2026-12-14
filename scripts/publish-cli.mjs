#!/usr/bin/env node
/**
 * Builds the pptx2html CLI with NativeAOT and drops it into `bundled-bin/<rid>/`.
 *
 * NativeAOT cannot cross-compile between operating systems (.NET fails with
 * "Cross-OS native compilation is not supported"), so the macOS binaries must be produced on a
 * macOS machine. Run this script there (or in CI) once per architecture:
 *
 *   node scripts/publish-cli.mjs --project ../pptx-to-ppt/src/PPTXToHTML.Cli/PPTXToHTML.Cli.csproj --rid osx-arm64
 *   node scripts/publish-cli.mjs --project ../pptx-to-ppt/src/PPTXToHTML.Cli/PPTXToHTML.Cli.csproj --rid osx-x64
 *
 * The project publishes `data/design` and `profiles/fonts` next to the binary via its csproj
 * Content items, so the whole publish output is copied.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parse(argv) {
  const options = { configuration: "Release", rid: undefined, project: undefined, keep: false, selfContained: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--project") options.project = argv[++index];
    else if (arg === "--rid") options.rid = argv[++index];
    else if (arg === "--configuration") options.configuration = argv[++index];
    else if (arg === "--keep") options.keep = true;
    else if (arg === "--self-contained") options.selfContained = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function hostRid() {
  if (process.platform === "win32") return process.arch === "arm64" ? "win-arm64" : "win-x64";
  if (process.platform === "darwin") return `osx-${process.arch === "arm64" ? "arm64" : "x64"}`;
  return `${process.platform}-${process.arch}`;
}

function assertSameOs(rid) {
  const targetOs = rid.startsWith("osx-") ? "darwin" : rid.startsWith("win-") ? "win32" : "linux";
  if (targetOs !== process.platform) {
    throw new Error(
      `NativeAOT cannot cross-compile ${rid} from ${process.platform}: .NET reports "Cross-OS native compilation is not supported".\n` +
        `Build this RID on a ${targetOs} machine (or use the GitHub Actions workflow).`,
    );
  }
}

const options = parse(process.argv.slice(2));
if (options.help || !options.project) {
  console.log(
    [
      "Usage: node scripts/publish-cli.mjs --project <PPTXToHTML.Cli.csproj> [--rid <rid>] [--configuration Release] [--self-contained]",
      "",
      "  --rid   default: this machine's RID (osx-arm64, osx-x64, win-x64, linux-x64 …)",
      "",
      "Builds with -p:PublishAot=true and copies the output into bundled-bin/<rid>/.",
      "  --self-contained  build without NativeAOT; allowed across operating systems (larger file)",
    ].join("\n"),
  );
  process.exit(options.help ? 0 : 1);
}

const project = resolve(options.project);
const rid = options.rid ?? hostRid();
// NativeAOT cannot cross-compile between operating systems; a self-contained (non-AOT) build can,
// which is how a macOS binary can be produced from Windows/Linux at the cost of a larger file.
if (!options.selfContained) assertSameOs(rid);

if (!existsSync(join(project, "..", ""))) throw new Error(`project not found: ${project}`);

const output = join(ROOT, ".tmp", `publish-${rid}`);
const target = join(ROOT, "bundled-bin", rid);
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

console.log(`publishing ${project}\n  rid: ${rid}\n  → ${output}`);
const publishArgs = options.selfContained
  ? ["publish", project, "-c", options.configuration, "-r", rid, "--self-contained", "true", "-p:PublishAot=false", "-p:PublishSingleFile=true", "-o", output]
  : ["publish", project, "-c", options.configuration, "-r", rid, "-p:PublishAot=true", "-o", output];
if (options.selfContained) console.warn("self-contained build: runnable, but not NativeAOT (large file)");
execFileSync("dotnet", publishArgs, { stdio: "inherit" });


const binaryName = rid.startsWith("win-") ? "pptx2html.exe" : "pptx2html";
const binary = join(output, binaryName);
if (!existsSync(binary)) {
  throw new Error(`publish finished but ${binaryName} is missing in ${output}\nfiles: ${readdirSync(output).join(", ")}`);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// The project copies data/design and profiles/fonts through Content items; keep whatever it emitted,
// but never ship debug symbols: bundled-bin is published to npm, and .pdb files are tens of megabytes.
for (const entry of readdirSync(output)) {
  if (entry.toLowerCase().endsWith(".pdb")) continue;
  cpSync(join(output, entry), join(target, entry), { recursive: true });
}

if (!rid.startsWith("win-")) {
  execFileSync("chmod", ["755", join(target, binaryName)]);
  if (process.platform === "darwin") {
    // arm64 macOS refuses unsigned binaries; an ad-hoc signature is enough for local/distributed use.
    const signed = spawnSync("codesign", ["--force", "--sign", "-", join(target, binaryName)], { stdio: "inherit" });
    if (signed.status !== 0) console.warn("codesign failed; the binary may need a manual ad-hoc signature on macOS");
  }
}

const size = statSync(join(target, binaryName)).size;
console.log(`\nbundled ${rid}: ${join(target, binaryName)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
if (!options.keep) rmSync(join(ROOT, ".tmp"), { recursive: true, force: true });
