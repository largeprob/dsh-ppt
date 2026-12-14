import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";

import { readDeckDocument } from "./deckfile.js";
import { renderChartSvg } from "./chart-render.js";

const EMU_PER_PX = 6350;
const emu = (px: number): number => Math.round((Number.isFinite(px) ? px : 0) * EMU_PER_PX);
const escapeXml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const normalizeColor = (value: unknown, fallback = "1F2430"): string => {
  const raw = typeof value === "string" ? value.trim().replace(/^#/, "") : "";
  return /^[0-9a-fA-F]{6}$/.test(raw) ? raw.toUpperCase() : fallback;
};

type AnyRecord = Record<string, any>;

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** Text body: every paragraph maps to one `<a:p>`, every run to one `<a:r>` (line breaks become `<a:br/>`). */
function textShape(block: AnyRecord, index: number, layers: AnyRecord[]): string {
  const frame = block.frame ?? {};
  const textLayer = layers.find((layer) => layer?.type === "text");
  if (!textLayer) return "";
  const style = textLayer.style ?? {};
  const size = Number(style.size) > 0 ? Number(style.size) : 24;
  const color = normalizeColor(style.fill?.color ?? style.fill?.value);
  const font = typeof style.font === "string" && style.font.trim() ? style.font.trim() : "Microsoft YaHei";
  const bold = style.bold ? ' b="1"' : "";
  const italics = style.italic ? ' i="1"' : "";
  const paras: string[] = [];
  for (const para of Array.isArray(textLayer.paras) ? textLayer.paras : []) {
    const runs: string[] = [];
    for (const run of Array.isArray(para?.runs) ? para.runs : []) {
      if (typeof run?.text !== "string") continue;
      const lines = run.text.split(/\r?\n/);
      lines.forEach((line: string, lineIndex: number) => {
        if (lineIndex > 0) runs.push("<a:br/>");
        if (line.length === 0) return;
        runs.push(
          `<a:r><a:rPr lang="zh-CN" sz="${Math.round(size * 50)}"${bold}${italics} smtClean="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${escapeXml(font)}"/><a:ea typeface="${escapeXml(font)}"/></a:rPr><a:t>${escapeXml(line)}</a:t></a:r>`,
        );
      });
    }
    if (runs.length === 0) continue;
    const align = para?.style?.align === "ctr" ? "ctr" : para?.style?.align === "r" ? "r" : para?.style?.align === "just" ? "just" : "l";
    const linePx = Number(para?.style?.lineHeight?.px);
    const line = Number.isFinite(linePx) && linePx > 0 ? `<a:lnSpc><a:spcPts val="${Math.round(linePx * 50)}"/></a:lnSpc>` : "";
    paras.push(`<a:p><a:pPr algn="${align}">${line}</a:pPr>${runs.join("")}</a:p>`);
  }
  if (paras.length === 0) return "";
  const anchor = textLayer.box?.anchor === "ctr" ? "ctr" : textLayer.box?.anchor === "b" ? "b" : "t";
  return `<p:sp><p:nvSpPr><p:cNvPr id="${index}" name="${escapeXml(String(block.name ?? `Text ${index}`))}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="${anchor}" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>${paras.join("")}</p:txBody></p:sp>`;
}

function rectShape(block: AnyRecord, index: number, warnings: string[]): string {
  const frame = block.frame ?? {};
  const fill = block.fill ?? {};
  const geom = block.geom ?? {};
  const prst = geom.kind === "preset" && geom.prst === "ellipse" ? "ellipse" : "rect";
  if (fill.kind !== "solid") {
    warnings.push(`第 ${index} 个块使用了 ${String(fill.kind ?? "未知")} 填充，导出为纯色回退`);
  }
  const color = normalizeColor(fill.color ?? fill.stops?.[0]?.color ?? "#EDE9FE");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${index}" name="${escapeXml(String(block.name ?? `Shape ${index}`))}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

type MediaTable = Map<string, { part: string; index: number; data?: Buffer }>;

/** One chart media part resolved for a block on the current page. */
type ChartEntry = { part: string; rid: string };

/**
 * Renders a chart block to an SVG media part and remembers the block → part mapping. Identical
 * options share one part, so repeated charts (e.g. a duplicated block) do not bloat the package.
 */
function chartShape(
  block: AnyRecord,
  index: number,
  entry: ChartEntry,
  slideRels: string[],
): string {
  const frame = block.frame ?? {};
  slideRels.push(
    `<Relationship Id="${entry.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${entry.part}"/>`,
  );
  const name = escapeXml(String(block.name ?? `Chart ${index}`));
  return `<p:pic><p:nvPicPr><p:cNvPr id="${index}" name="${name}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${entry.rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function pictureShape(block: AnyRecord, index: number, src: string, deckDir: string, media: MediaTable, slideRels: string[], warnings: string[]): string {
  const file = join(deckDir, "media", src);
  const fallback = join(deckDir, "assets", "design", src);
  const path = existsSync(file) ? file : existsSync(fallback) ? fallback : null;
  if (!path) {
    warnings.push(`图片缺失：${src}`);
    return "";
  }
  let entry = media.get(path);
  if (!entry) {
    const ext = extname(path).toLowerCase().replace(".", "") || "png";
    if (!MIME[ext]) {
      warnings.push(`不支持的图片格式：${src}`);
      return "";
    }
    entry = { part: `image${media.size + 1}.${ext}`, index: media.size + 1 };
    media.set(path, entry);
  }
  const rid = `rId${slideRels.length + 2}`;
  slideRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${entry.part}"/>`);
  const frame = block.frame ?? {};
  return `<p:pic><p:nvPicPr><p:cNvPr id="${index}" name="${escapeXml(String(block.name ?? `Picture ${index}`))}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function slideXml(
  page: AnyRecord,
  deckDir: string,
  media: MediaTable,
  charts: Map<string, string>,
  warnings: string[],
): { xml: string; rels: string } {
  const blocks: AnyRecord[] = Array.isArray(page.blocks) ? page.blocks : [];
  const shapes: string[] = [];
  const imageRels: string[] = [];
  let id = 2;

  for (const block of blocks) {
    const layers: AnyRecord[] = Array.isArray(block.content) ? block.content : [];
    const chart = layers.find((layer) => layer?.type === "chart");
    if (chart) {
      const part = charts.get(block.id);
      if (!part) {
        warnings.push(`第 ${page.index ?? "?"} 页图表「${String(block.name ?? block.id)}」渲染失败，已跳过`);
        continue;
      }
      shapes.push(chartShape(block, id++, { part, rid: `rId${imageRels.length + 2}` }, imageRels));
      continue;
    }
    const imageLayer = layers.find((layer) => layer?.type === "image");
    const picture = block.fill?.kind === "picture" ? block.fill : imageLayer;
    if (picture?.src) {
      const shape = pictureShape(block, id++, String(picture.src), deckDir, media, imageRels, warnings);
      if (shape) shapes.push(shape);
      continue;
    }
    const text = textShape(block, id++, layers);
    if (text) {
      shapes.push(text);
      continue;
    }
    if (block.fill?.kind === "solid" || block.geom?.kind === "preset") {
      shapes.push(rectShape(block, id++, warnings));
    }
  }

  const bg = page.bg?.kind === "solid" ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${normalizeColor(page.bg.color ?? page.bg.fill?.color, "FFFFFF")}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
  if (page.bg && page.bg.kind !== "solid") warnings.push("页面背景不是纯色，导出为白色回退");

  const xml = `${HEADER}
<p:sld ${NS}><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

  // Every slide must relate to its layout; PowerPoint treats a layout-less slide as damaged.
  const layoutRel = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>';
  const rels = `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${layoutRel}${imageRels.join("")}</Relationships>`;
  return { xml, rels };
}

const THEME = `${HEADER}
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="DSH-PPT"><a:themeElements><a:clrScheme name="DSH-PPT"><a:dk1><a:srgbClr val="1F2430"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="3B3F5C"/></a:dk2><a:lt2><a:srgbClr val="F5F3FF"/></a:lt2><a:accent1><a:srgbClr val="7A5CF6"/></a:accent1><a:accent2><a:srgbClr val="A78BFA"/></a:accent2><a:accent3><a:srgbClr val="F59E0B"/></a:accent3><a:accent4><a:srgbClr val="10B981"/></a:accent4><a:accent5><a:srgbClr val="3B82F6"/></a:accent5><a:accent6><a:srgbClr val="EC4899"/></a:accent6><a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme><a:fontScheme name="DSH-PPT"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:majorFont><a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:minorFont></a:fontScheme><a:fmtScheme name="DSH-PPT"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

const MASTER = `${HEADER}
<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200" lang="zh-CN"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const LAYOUT = `${HEADER}
<p:sldLayout ${NS} type="blank" preserve="1" matchingName="Blank" showMasterSp="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

const PRES_PROPS = `${HEADER}<p:presentationPr ${NS}/>`;
const VIEW_PROPS = `${HEADER}<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`;
const TABLE_STYLES = `${HEADER}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`;

function presentationXml(sldIds: string[]): string {
  return `${HEADER}
<p:presentation ${NS} saveSubsetFonts="1" autoCompressPictures="0"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIds.join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr><a:lvl1pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl1pPr><a:lvl2pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl2pPr><a:lvl3pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl3pPr></p:defaultTextStyle></p:presentation>`;
}

function coreXml(title: string): string {
  const now = new Date().toISOString();
  return `${HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:creator>DSH-PPT</dc:creator><cp:lastModifiedBy>DSH-PPT</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
}

function appXml(pages: number, paragraphs: number): string {
  return `${HEADER}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>DSH-PPT</Application><PresentationFormat>Widescreen</PresentationFormat><Slides>${pages}</Slides><Paragraphs>${paragraphs}</Paragraphs></Properties>`;
}

/** ZIP with DEFLATE entries; `[Content_Types].xml` is written first, as PowerPoint does. */
function makeZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data);
    const compressed = deflateRawSync(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, compressed);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(8, 10);
    header.writeUInt16LE(dosTime, 12);
    header.writeUInt16LE(dosDate, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(compressed.length, 20);
    header.writeUInt32LE(entry.data.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, name);
    offset += local.length + name.length + compressed.length;
  }

  const centralSize = central.reduce((sum, buf) => sum + buf.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, ...central, end]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a native .pptx from deck JSON alone (no source master). Text, solid shapes,
 * pictures and solid page backgrounds are supported; richer fills fall back to solid.
 *
 * The package follows PowerPoint's own scaffold: content-types first, deflate entries, every slide
 * related to the blank layout, and presProps/viewProps/tableStyles/docProps present. A schema-valid
 * but sparse package makes PowerPoint show its repair dialog even when Open XML validation passes.
 */
export async function buildPptxFromDeck(deckDir: string, outPath: string): Promise<{ pages: number; warnings: string[] }> {
  const deck = await readDeckDocument(deckDir);
  const pages: AnyRecord[] = Array.isArray(deck.pages) ? deck.pages : [];
  if (pages.length === 0) throw new Error("deck has no pages");

  const warnings: string[] = [];
  const media: MediaTable = new Map();
  const entries: Array<{ name: string; data: Buffer }> = [];
  const sldIds: string[] = [];
  const slideRels: string[] = [];
  let paragraphs = 0;
  let chartCount = 0;

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index] ?? {};
    const blocks: AnyRecord[] = Array.isArray(page.blocks) ? page.blocks : [];
    for (const block of blocks) {
      paragraphs += Array.isArray(block.content) ? block.content.reduce((sum: number, layer: AnyRecord) => sum + (Array.isArray(layer?.paras) ? layer.paras.length : 0), 0) : 0;
    }

    // Charts are rendered host-side to SVG (ECharts SSR) and embedded as picture parts; identical
    // options share one media part through the content hash.
    const pageCharts = new Map<string, string>();
    for (const block of blocks) {
      const layers: AnyRecord[] = Array.isArray(block.content) ? block.content : [];
      const chart = layers.find((layer) => layer?.type === "chart");
      if (!chart) continue;
      const frame = block.frame ?? {};
      try {
        const svg = renderChartSvg({
          option: (chart.option ?? {}) as Record<string, unknown>,
          width: Number(frame.w) || 1,
          height: Number(frame.h) || 1,
          theme: chart.theme && typeof chart.theme === "object" ? chart.theme : undefined,
          background: typeof chart.background === "string" ? chart.background : undefined,
        });
        const key = `chart:${createHash("sha1").update(svg).digest("hex")}`;
        let entry = media.get(key);
        if (!entry) {
          chartCount += 1;
          entry = { part: `chart${chartCount}.svg`, index: media.size + 1, data: Buffer.from(svg, "utf8") };
          media.set(key, entry);
        }
        pageCharts.set(String(block.id), entry.part);
      } catch (error) {
        warnings.push(
          `第 ${index + 1} 页图表「${String(block.name ?? block.id)}」渲染失败：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    const slide = slideXml(page, deckDir, media, pageCharts, warnings);
    entries.push({ name: `ppt/slides/slide${index + 1}.xml`, data: Buffer.from(slide.xml, "utf8") });
    entries.push({ name: `ppt/slides/_rels/slide${index + 1}.xml.rels`, data: Buffer.from(slide.rels, "utf8") });
    sldIds.push(`<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`);
    slideRels.push(`<Relationship Id="rId${index + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`);
  }

  for (const [key, entry] of media) {
    entries.push({ name: `ppt/media/${entry.part}`, data: entry.data ?? (await readFile(key)) });
  }

  if (chartCount > 0) {
    warnings.push("图表以 SVG 图片嵌入，需要 PowerPoint 2016+ 或较新版本的 WPS 打开");
  }

  const extensions = new Set([...media.values()].map((entry) => extname(entry.part).toLowerCase().replace(".", "")));
  const imageDefaults = [...extensions]
    .filter((ext) => MIME[ext])
    .map((ext) => `<Default Extension="${ext}" ContentType="${MIME[ext]}"/>`)
    .join("");
  const last = pages.length + 1;
  const rIdTheme = last + 1;
  const rIdPres = last + 2;
  const rIdView = last + 3;
  const rIdTable = last + 4;

  const overrides = [
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    `<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>`,
    `<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>`,
    `<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>`,
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`,
    ...pages.map((_page, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`),
  ].join("");

  const contentTypes = `${HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageDefaults}${overrides}</Types>`;

  const packageRels = `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;

  const presentationRels = `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slideRels.join("")}<Relationship Id="rId${rIdTheme}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId${rIdPres}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId${rIdView}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId${rIdTable}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/></Relationships>`;

  const body: Array<{ name: string; data: Buffer }> = [
    { name: "ppt/presentation.xml", data: Buffer.from(presentationXml(sldIds), "utf8") },
    { name: "ppt/_rels/presentation.xml.rels", data: Buffer.from(presentationRels, "utf8") },
    { name: "ppt/presProps.xml", data: Buffer.from(PRES_PROPS, "utf8") },
    { name: "ppt/viewProps.xml", data: Buffer.from(VIEW_PROPS, "utf8") },
    { name: "ppt/tableStyles.xml", data: Buffer.from(TABLE_STYLES, "utf8") },
    ...entries,
    { name: "ppt/slideMasters/slideMaster1.xml", data: Buffer.from(MASTER, "utf8") },
    {
      name: "ppt/slideMasters/_rels/slideMaster1.xml.rels",
      data: Buffer.from(
        `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`,
        "utf8",
      ),
    },
    { name: "ppt/slideLayouts/slideLayout1.xml", data: Buffer.from(LAYOUT, "utf8") },
    {
      name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
      data: Buffer.from(
        `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`,
        "utf8",
      ),
    },
    { name: "ppt/theme/theme1.xml", data: Buffer.from(THEME, "utf8") },
    { name: "docProps/core.xml", data: Buffer.from(coreXml(String(deck.name ?? "DSH-PPT")), "utf8") },
    { name: "docProps/app.xml", data: Buffer.from(appXml(pages.length, paragraphs), "utf8") },
  ];

  const all = [{ name: "[Content_Types].xml", data: Buffer.from(contentTypes, "utf8") }, { name: "_rels/.rels", data: Buffer.from(packageRels, "utf8") }, ...body];

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, makeZip(all));
  return { pages: pages.length, warnings };
}
