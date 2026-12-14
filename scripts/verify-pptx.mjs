#!/usr/bin/env node
/**
 * Structural checks for a generated .pptx.
 *
 *   node scripts/verify-pptx.mjs <deck.pptx>
 *
 * PowerPoint shows its repair dialog for packages that are schema-valid but miss scaffold parts or
 * relationship edges (Open XML validation does not report those). These checks cover the invariants
 * the freedom-mode exporter must keep.
 */
import { readFileSync, existsSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const file = process.argv[2];
if (!file) {
  console.error("usage: node scripts/verify-pptx.mjs <deck.pptx>");
  process.exit(2);
}
if (!existsSync(file)) {
  console.error(`not found: ${file}`);
  process.exit(2);
}

const buffer = readFileSync(file);
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/** Read the central directory, preserving entry order and compression method. */
function readCentralDirectory(data) {
  let eocd = -1;
  for (let index = data.length - 22; index >= Math.max(0, data.length - 22 - 0xffff); index -= 1) {
    if (data.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error("end of central directory not found");
  const count = data.readUInt16LE(eocd + 10);
  let offset = data.readUInt32LE(eocd + 16);
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    if (data.readUInt32LE(offset) !== 0x02014b50) throw new Error(`bad central header at ${offset}`);
    const method = data.readUInt16LE(offset + 10);
    const compressedSize = data.readUInt32LE(offset + 20);
    const nameLength = data.readUInt16LE(offset + 28);
    const extraLength = data.readUInt16LE(offset + 30);
    const commentLength = data.readUInt16LE(offset + 32);
    const name = data.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.push({ name, method, compressedSize });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const entries = readCentralDirectory(buffer);
const names = entries.map((entry) => entry.name);
const entryByName = new Map(entries.map((entry) => [entry.name, entry]));

check(names[0] === "[Content_Types].xml", `[Content_Types].xml must be the first ZIP entry (got ${names[0]})`);
const stored = entries.filter((entry) => entry.method !== 8);
check(stored.length === 0, `entries must use DEFLATE (method 8): ${stored.slice(0, 3).map((entry) => entry.name).join(", ")}`);

function readEntry(name) {
  const entry = entryByName.get(name);
  if (!entry) throw new Error(`missing entry: ${name}`);
  const localOffset = findLocalOffset(name);
  const dataOffset = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
  const raw = buffer.subarray(dataOffset, dataOffset + entry.compressedSize);
  return entry.method === 8 ? inflateRawSync(raw).toString("utf8") : raw.toString("utf8");
}

function findLocalOffset(name) {
  // The local headers appear in the same order as the central directory.
  let cursor = 0;
  for (const entry of entries) {
    if (entry.name === name) return cursor;
    if (buffer.readUInt32LE(cursor) !== 0x04034b50) throw new Error(`bad local header at ${cursor}`);
    const nameLength = buffer.readUInt16LE(cursor + 26);
    const extraLength = buffer.readUInt16LE(cursor + 28);
    const localName = buffer.toString("utf8", cursor + 30, cursor + 30 + nameLength);
    if (localName !== entry.name) throw new Error(`local/central name mismatch at ${cursor}`);
    cursor += 30 + nameLength + extraLength + entry.compressedSize;
  }
  throw new Error(`local header not found: ${name}`);
}

const required = [
  "docProps/core.xml",
  "docProps/app.xml",
  "ppt/presentation.xml",
  "ppt/_rels/presentation.xml.rels",
  "ppt/presProps.xml",
  "ppt/viewProps.xml",
  "ppt/tableStyles.xml",
  "ppt/theme/theme1.xml",
  "ppt/slideMasters/slideMaster1.xml",
  "ppt/slideLayouts/slideLayout1.xml",
];
for (const name of required) check(names.includes(name), `missing required part: ${name}`);

const contentTypes = readEntry("[Content_Types].xml");
for (const part of ["/ppt/presProps.xml", "/ppt/viewProps.xml", "/ppt/tableStyles.xml", "/docProps/core.xml", "/docProps/app.xml"]) {
  check(contentTypes.includes(`PartName="${part}"`), `[Content_Types].xml lacks an override for ${part}`);
}

const slides = names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
check(slides.length > 0, "package contains no slides");

// Charts are embedded as SVG picture parts; Office resolves them through the svg content-type default.
const svgMedia = names.filter((name) => /^ppt\/media\/.+\.svg$/.test(name));
if (svgMedia.length > 0) {
  check(contentTypes.includes('Extension="svg"'), '[Content_Types].xml lacks a Default for svg chart media');
}

const relsOf = new Map();
for (const name of names) {
  if (!name.endsWith(".rels")) continue;
  const rels = readEntry(name);
  relsOf.set(name.replace(/_rels\/(.*)\.rels$/, "$1"), rels);
}

const resolve = (partName, target) => {
  const base = partName.includes("/") ? partName.slice(0, partName.lastIndexOf("/")) : "";
  const parts = `${base}/${target}`.split("/");
  const stack = [];
  for (const segment of parts) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") stack.pop();
    else stack.push(segment);
  }
  return stack.join("/");
};

const relRegex = /<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bType="([^"]+)"[^>]*\bTarget="([^"]+)"[^>]*\/>/g;
for (const [partName, rels] of relsOf) {
  for (const match of rels.matchAll(relRegex)) {
    const target = match[3];
    if (target.startsWith("http://") || target.startsWith("https://")) continue;
    const resolved = resolve(partName, target);
    check(names.includes(resolved), `${partName} relationship ${match[1]} points at missing part ${resolved}`);
  }
}

for (const slide of slides) {
  const rels = relsOf.get(slide);
  check(Boolean(rels), `${slide} has no relationship part`);
  check(Boolean(rels && rels.includes("relationships/slideLayout")), `${slide} is not related to a slide layout`);
}

// Charts are native parts: a graphicFrame points at ppt/charts/chartN.xml, which points at an
// embedded workbook. A chart that fails any of these edges is either invisible or un-editable in
// PowerPoint, so they are checked together.
const chartParts = names.filter((name) => /^ppt\/charts\/chart\d+\.xml$/.test(name));
const workbookParts = names.filter((name) => /^ppt\/embeddings\/.+\.xlsx$/.test(name));
if (chartParts.length > 0) {
  check(contentTypes.includes('Extension="xlsx"'), '[Content_Types].xml lacks a Default for xlsx chart workbooks');
}

for (const chartPart of chartParts) {
  check(
    contentTypes.includes(`PartName="/${chartPart}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"`),
    `${chartPart} has no content-type Override`,
  );

  const xml = readEntry(chartPart);
  check(xml.includes("<c:chartSpace"), `${chartPart} is not a chartSpace part`);

  const series = xml.match(/<c:ser>/g)?.length ?? 0;
  check(series > 0, `${chartPart} has no c:ser`);

  if (xml.includes("<c:externalData")) {
    const rels = relsOf.get(chartPart);
    check(Boolean(rels), `${chartPart} has no relationship part`);
    const match = rels?.match(/<Relationship\b[^>]*Type="[^"]*\/relationships\/package"[^>]*Target="([^"]+)"/);
    check(Boolean(match), `${chartPart} does not point at an embedded workbook`);
    if (match) {
      const target = resolve(chartPart, match[1]);
      check(names.includes(target), `${chartPart} workbook ${target} is missing`);
      check(/^ppt\/embeddings\/.+\.xlsx$/.test(target), `${chartPart} workbook is not an .xlsx part`);
    }
  } else {
    check(false, `${chartPart} has no c:externalData (PowerPoint cannot edit its data)`);
  }

  // Cached points must agree with their count, or PowerPoint shows an empty chart.
  for (const cache of xml.match(/<c:numCache>.*?<\/c:numCache>/g) ?? []) {
    const count = Number(cache.match(/<c:ptCount val="(\d+)"/)?.[1] ?? "-1");
    const points = cache.match(/<c:pt idx=/g)?.length ?? 0;
    check(count === points, `${chartPart} numCache ptCount=${count} but has ${points} pt element(s)`);
  }
}

const chartFrames = slides.flatMap((slide) => {
  const xml = readEntry(slide);
  const rels = relsOf.get(slide) ?? "";
  return [...xml.matchAll(/<c:chart\b[^>]*\br:id="([^"]+)"/g)].map((match) => ({ slide, rid: match[1], rels }));
});
if (chartFrames.length > 0) {
  check(chartParts.length > 0, "the slides reference charts but the package has no chart parts");
}
for (const frame of chartFrames) {
  const match = frame.rels.match(new RegExp(`<Relationship\\b[^>]*Id="${frame.rid}"[^>]*Target="([^"]+)"`));
  check(Boolean(match), `${frame.slide} chart relationship ${frame.rid} is missing`);
  if (match) {
    const target = resolve(frame.slide, match[1]);
    check(names.includes(target), `${frame.slide} chart ${target} is missing`);
  }
}

if (failures.length > 0) {
  console.error(`FAILED ${file}`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`OK ${file}`);
console.log(
  `  entries=${entries.length} slides=${slides.length} charts=${chartParts.length} deflated=${entries.length - stored.length}`,
);
