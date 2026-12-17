#!/usr/bin/env node
// Generates the npm download badges that the README points at. The two SVGs are served from the
// repository's `npm-downloads` branch (not from main), so they can be refreshed every day without
// touching the release history. .github/workflows/npm-downloads.yml runs this script on a schedule
// and force-pushes the result to that branch.
//
// Local run (writes into ./badge-out, which is gitignored):
//   node scripts/gen-download-badges.mjs --out badge-out
//
// The monthly value counts downloads from both the npm registry and the npmmirror mirror (the
// registry most users in China hit); the total value is all-time, from the first publish.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const OUT = outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : join(ROOT, "badge-out");

const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8")).name;

async function fetchJson(url, tries = 4) {
  let lastError;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "dsh-ppt-download-badges" },
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < tries) await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
    }
  }
  throw new Error(`GET ${url} failed: ${lastError?.message ?? lastError}`);
}

const count = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
};
const format = (value) => count(value).toLocaleString("en-US");
const escapeXml = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Shields-style flat badge: dark label on the left, green value on the right. */
function badge({ label, value, fill, title }) {
  const labelWidth = Math.ceil(label.length * 6.6) + 12;
  const valueWidth = Math.ceil(value.length * 6.6) + 12;
  const width = labelWidth + valueWidth;
  const labelX = labelWidth * 5;
  const valueX = (labelWidth + valueWidth / 2) * 10;
  const labelText = (labelWidth - 12) * 10;
  const valueText = (valueWidth - 12) * 10;
  const text = (x, y, length, value, extra = "") =>
    `<text${extra} x="${x}" y="${y}" transform="scale(.1)" textLength="${length}">${escapeXml(value)}</text>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(label)}: ${escapeXml(value)}">` +
    `<title>${escapeXml(title)}</title>` +
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
    `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${labelWidth}" height="20" fill="#555"/>` +
    `<rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${fill}"/>` +
    `<rect width="${width}" height="20" fill="url(#s)"/></g>` +
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="110">` +
    text(labelX, 150, labelText, label, ` aria-hidden="true" fill="#010101" fill-opacity=".3"`) +
    text(labelX, 140, labelText, label) +
    text(valueX, 150, valueText, value, ` aria-hidden="true" fill="#010101" fill-opacity=".3"`) +
    text(valueX, 140, valueText, value) +
    `</g></svg>\n`
  );
}

const [metadata, npmMonth, mirrorMonth] = await Promise.all([
  fetchJson(`https://registry.npmjs.org/${pkg}`),
  fetchJson(`https://api.npmjs.org/downloads/point/last-month/${pkg}`),
  fetchJson(`https://registry.npmmirror.com/downloads/point/last-month/${pkg}`),
]);

const today = new Date().toISOString().slice(0, 10);
const since = String(metadata?.time?.created ?? "").slice(0, 10) || today;
const [npmTotal, mirrorTotal] = await Promise.all([
  fetchJson(`https://api.npmjs.org/downloads/point/${since}:${today}/${pkg}`),
  fetchJson(`https://registry.npmmirror.com/downloads/point/${since}:${today}/${pkg}`),
]);

const monthly = { npm: count(npmMonth.downloads), npmmirror: count(mirrorMonth.downloads) };
monthly.total = monthly.npm + monthly.npmmirror;
const total = { npm: count(npmTotal.downloads), npmmirror: count(mirrorTotal.downloads) };
total.downloads = total.npm + total.npmmirror;
const monthStart = [npmMonth.start, mirrorMonth.start].filter(Boolean).sort()[0] ?? "";
const monthEnd = [npmMonth.end, mirrorMonth.end].filter(Boolean).sort().at(-1) ?? "";

await mkdir(join(OUT, "assets"), { recursive: true });
await writeFile(
  join(OUT, "assets", `${pkg}-downloads.svg`),
  badge({
    label: "downloads",
    value: `${format(monthly.total)}/month`,
    fill: "#4c1",
    title: `downloads: ${format(monthly.total)}/month (npm ${format(monthly.npm)}/month + npmmirror ${format(monthly.npmmirror)}/month); ${monthStart} to ${monthEnd}`,
  }),
);
await writeFile(
  join(OUT, "assets", `${pkg}-total-downloads.svg`),
  badge({
    label: "total downloads",
    value: format(total.downloads),
    fill: "#4c1",
    title: `total downloads: ${format(total.downloads)} (npm ${format(total.npm)} + npmmirror ${format(total.npmmirror)}); since ${since}`,
  }),
);
await writeFile(
  join(OUT, "downloads.json"),
  JSON.stringify(
    {
      schemaVersion: 1,
      package: pkg,
      generatedAt: new Date().toISOString(),
      monthly: { ...monthly, start: monthStart, end: monthEnd },
      total: { ...total, since },
    },
    null,
    2,
  ) + "\n",
);
await writeFile(
  join(OUT, "README.md"),
  "# npm-downloads\n\n" +
    "This orphan branch is written by `scripts/gen-download-badges.mjs` from the `main` branch\n" +
    "(`.github/workflows/npm-downloads.yml`, daily). It only serves the download badges and\n" +
    "`downloads.json` for the README; do not edit it by hand.\n",
);
console.log(`wrote ${pkg} badges to ${OUT}`);
console.log(`monthly: ${format(monthly.total)} (npm ${format(monthly.npm)} + npmmirror ${format(monthly.npmmirror)}); total: ${format(total.downloads)} since ${since}`);
