import { chmodSync, existsSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
// src/host/cli.ts
/**
* .NET runtime identifier for this host.
*
* `process.platform` says `darwin`, while .NET publishes macOS binaries under `osx-*`; the bundled
* directories follow the .NET RID so one name works everywhere.
*/
function hostRid() {
	if (process.platform === "win32") return process.arch === "arm64" ? "win-arm64" : "win-x64";
	if (process.platform === "darwin") return `osx-${process.arch === "arm64" ? "arm64" : "x64"}`;
	return `${process.platform}-${process.arch}`;
}
/** macOS Gatekeeper keeps a downloaded binary's quarantine flag; strip it when Node can. */
function unblock(binary) {
	if (process.platform !== "darwin") return;
	try {
		spawn("xattr", [
			"-d",
			"com.apple.quarantine",
			binary
		], {
			stdio: "ignore",
			detached: true
		}).unref();
	} catch {}
}
/** Absolute path of the compiled CLI: explicit setting, bundled binary, then PATH. */
function resolveCli(configured) {
	if (configured && configured.trim() !== "") return configured.trim();
	const env = process.env.DSH_PPT_CLI;
	if (env && env.trim() !== "" && existsSync(env.trim())) return env.trim();
	const here = dirname(fileURLToPath(import.meta.url));
	const rid = hostRid();
	const exe = process.platform === "win32" ? "pptx2html.exe" : "pptx2html";
	const found = [join(here, "..", "bundled-bin", rid, exe), join(here, "..", "..", "bundled-bin", rid, exe)].find((candidate) => existsSync(candidate));
	if (!found) return null;
	if (process.platform !== "win32") {
		try {
			if ((statSync(found).mode & 73) === 0) chmodSync(found, 493);
		} catch {}
		unblock(found);
	}
	return found;
}
/** Runs one CLI command and returns its JSON payload (the CLI is always called with `--json`). */
function runCli(binary, args, cwd, timeoutMs = 6e5) {
	return new Promise((resolve, reject) => {
		const child = spawn(binary, args, {
			cwd,
			windowsHide: true
		});
		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => {
			child.kill();
			reject(/* @__PURE__ */ new Error(`CLI timeout after ${Math.round(timeoutMs / 1e3)}s`));
		}, timeoutMs);
		child.stdout.on("data", (chunk) => {
			stdout += chunk.toString("utf8");
		});
		child.stderr.on("data", (chunk) => {
			stderr += chunk.toString("utf8");
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			let json = null;
			const start = stdout.indexOf("{");
			if (start >= 0) try {
				json = JSON.parse(stdout.slice(start));
			} catch {
				json = null;
			}
			resolve({
				ok: code === 0,
				json,
				stdout,
				stderr,
				code: code ?? -1
			});
		});
	});
}
// src/host/paths.ts
/** Package root: `lib/paths.js` → one level up. */
const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RESOURCES = join(PLUGIN_ROOT, "resources");
join(RESOURCES, "dashboard");
// src/host/version.ts
/** Local package version; read from the manifest so releases only need a bump. */
function localVersion() {
	try {
		return JSON.parse(readFileSync(join(PLUGIN_ROOT, "package.json"), "utf8")).version ?? "0.0.0";
	} catch {
		return "0.0.0";
	}
}
function parse(version) {
	const match = version.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
	if (!match) return null;
	return {
		numbers: [
			Number(match[1]),
			Number(match[2]),
			Number(match[3])
		],
		prerelease: match[4] ?? null
	};
}
/** Returns >0 when `a` is newer than `b`, <0 when older, 0 when equal (semver, prerelease-aware). */
function compareSemver(a, b) {
	const left = parse(a);
	const right = parse(b);
	if (!left || !right) return 0;
	for (let index = 0; index < 3; index += 1) if (left.numbers[index] !== right.numbers[index]) return left.numbers[index] - right.numbers[index];
	if (left.prerelease === right.prerelease) return 0;
	if (left.prerelease === null) return 1;
	if (right.prerelease === null) return -1;
	return left.prerelease.localeCompare(right.prerelease);
}
// src/host/update.ts
const RELEASES = "https://api.github.com/repos/largeprob/dsh-ppt/releases/latest";
const TIMEOUT_MS = 8e3;
const CACHE_MS = 6e5;
let cached = null;
/** Compares the local version with the repository's latest GitHub release. */
async function checkForUpdate(force) {
	const current = localVersion();
	if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.result;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	let result;
	try {
		const response = await fetch(RELEASES, {
			signal: controller.signal,
			headers: {
				accept: "application/vnd.github+json",
				"user-agent": `dsh-ppt/${current}`
			}
		});
		if (response.status === 404) result = {
			ok: false,
			current,
			message: "仓库还没有发布 Release"
		};
		else if (!response.ok) result = {
			ok: false,
			current,
			message: `GitHub 返回 HTTP ${response.status}`
		};
		else {
			const body = await response.json();
			const latest = (body.tag_name ?? "").trim();
			if (latest === "") result = {
				ok: false,
				current,
				message: "Release 缺少 tag_name"
			};
			else result = {
				ok: true,
				current,
				latest,
				updateAvailable: compareSemver(latest, current) > 0,
				url: body.html_url,
				name: body.name,
				publishedAt: body.published_at
			};
		}
	} catch (error) {
		result = {
			ok: false,
			current,
			message: error instanceof Error && error.name === "AbortError" ? "请求超时（8s）" : "无法连接 GitHub"
		};
	} finally {
		clearTimeout(timer);
	}
	cached = {
		at: Date.now(),
		result
	};
	return result;
}
// src/host/cover.ts
/**
* Reads the first page of a deck plus the images it references, so the panel can draw the cover
* with ordinary DOM instead of nested SVG.
*/
async function readCover(deckDir, pageNumber = 1) {
	const empty = {
		w: 1920,
		h: 1080
	};
	const structurePath = join(deckDir, "structure.json");
	if (!existsSync(structurePath)) return {
		ok: false,
		canvas: empty,
		blocks: [],
		assets: {},
		message: "缺少 structure.json"
	};
	const structure = JSON.parse(await readFile(structurePath, "utf8"));
	const canvas = {
		w: Math.round(structure.canvas?.w ?? 1920),
		h: Math.round(structure.canvas?.h ?? 1080)
	};
	const pageFile = (structure.pages?.[Math.max(0, pageNumber - 1)] ?? structure.pages?.[0])?.file;
	if (!pageFile) return {
		ok: false,
		canvas,
		blocks: [],
		assets: {},
		message: "没有页面"
	};
	const page = JSON.parse(await readFile(join(deckDir, pageFile), "utf8"));
	const blocks = Array.isArray(page.blocks) ? page.blocks : [];
	const assets = {};
	for (const src of collectSources(blocks)) {
		const data = await mediaDataUrl(deckDir, src);
		if (data) assets[src] = data;
	}
	return {
		ok: true,
		canvas,
		blocks,
		assets
	};
}
function collectSources(blocks) {
	const names = /* @__PURE__ */ new Set();
	for (const raw of blocks) {
		const block = raw;
		if (typeof block.fill?.src === "string") names.add(block.fill.src);
		for (const layer of Array.isArray(block.content) ? block.content : []) if (typeof layer?.src === "string") names.add(layer.src);
	}
	return [...names];
}
async function mediaDataUrl(deckDir, src) {
	const name = src.split(/[\\/]/).pop() ?? src;
	for (const folder of [
		"assets/design",
		"media",
		"."
	]) {
		const file = join(deckDir, folder, name);
		if (!existsSync(file)) continue;
		const extension = extname(name).toLowerCase();
		const mime = extension === ".png" ? "image/png" : extension === ".svg" ? "image/svg+xml" : extension === ".webp" ? "image/webp" : extension === ".gif" ? "image/gif" : "image/jpeg";
		const bytes = await readFile(file);
		if (bytes.length > 15e5) continue;
		return `data:${mime};base64,${bytes.toString("base64")}`;
	}
	return null;
}
// src/host/deckfile.ts
/** Reads a template/creation deck as one `pptx-deck/2` document (index + pages are assembled). */
const parseJson = (text) => JSON.parse(text.replace(/^\uFEFF/, ""));
async function readDeckDocument(deckDir) {
	const structure = parseJson(await readFile(join(deckDir, "structure.json"), "utf8"));
	if (structure.format !== "pptx-deck/2-index") return structure;
	const pages = [];
	for (const row of Array.isArray(structure.pages) ? structure.pages : []) {
		const file = typeof row?.file === "string" ? row.file : "";
		if (!file) continue;
		pages.push(parseJson(await readFile(join(deckDir, file), "utf8")));
	}
	return {
		format: "pptx-deck/2",
		canvas: structure.canvas,
		pages
	};
}
/** Writes a full deck document back as the split index + one JSON per page. */
async function writeDeckDocument(deckDir, deck) {
	const slidesDir = join(deckDir, "slides");
	await mkdir(slidesDir, { recursive: true });
	const previous = existsSync(join(deckDir, "structure.json")) ? parseJson(await readFile(join(deckDir, "structure.json"), "utf8")) : null;
	const previousRows = new Map((Array.isArray(previous?.pages) ? previous.pages : []).map((row) => [Number(row.index), row]));
	const pages = Array.isArray(deck.pages) ? deck.pages : [];
	const rows = [];
	let blocks = 0;
	for (let index = 0; index < pages.length; index += 1) {
		const page = pages[index] ?? {};
		const file = `slides/${String(index + 1).padStart(2, "0")}.json`;
		await writeFile(join(deckDir, file), JSON.stringify(page, null, 1), "utf8");
		const count = Array.isArray(page.blocks) ? page.blocks.length : 0;
		const before = previousRows.get(index + 1);
		const fact = Number(before?.fact ?? 0);
		rows.push({
			index: index + 1,
			title: typeof page.name === "string" ? page.name : String(before?.title ?? ""),
			file,
			blocks: count,
			fact,
			design: Math.max(0, count - fact)
		});
		blocks += count;
	}
	await writeFile(join(deckDir, "structure.json"), JSON.stringify({
		format: "pptx-deck/2-index",
		canvas: deck.canvas,
		blocks,
		pages: rows
	}, null, 1), "utf8");
	const metaPath = join(deckDir, "meta.json");
	if (existsSync(metaPath)) {
		const meta = parseJson(await readFile(metaPath, "utf8"));
		meta.pages = pages.length;
		meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		await writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
	}
}
/** Saves one uploaded media part into the deck's `media/` folder. */
async function saveMediaBytes(deckDir, fileName, bytes) {
	const mediaDir = join(deckDir, "media");
	await mkdir(mediaDir, { recursive: true });
	await writeFile(join(mediaDir, fileName), bytes);
}
/** Resolves a media part by name, preferring the deck's own `media/` over bundled decoration assets. */
function resolveMediaFile(deckDir, fileName) {
	for (const folder of ["media", "assets/design"]) {
		const file = join(deckDir, folder, fileName);
		if (existsSync(file)) return file;
	}
	return null;
}
// src/host/pptx-build.ts
const EMU_PER_PX = 6350;
const emu = (px) => Math.round((Number.isFinite(px) ? px : 0) * EMU_PER_PX);
const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const normalizeColor = (value, fallback = "1F2430") => {
	const raw = typeof value === "string" ? value.trim().replace(/^#/, "") : "";
	return /^[0-9a-fA-F]{6}$/.test(raw) ? raw.toUpperCase() : fallback;
};
const MIME = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	svg: "image/svg+xml",
	webp: "image/webp"
};
const NS = "xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"";
const HEADER = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
/** Text body: every paragraph maps to one `<a:p>`, every run to one `<a:r>` (line breaks become `<a:br/>`). */
function textShape(block, index, layers) {
	const frame = block.frame ?? {};
	const textLayer = layers.find((layer) => layer?.type === "text");
	if (!textLayer) return "";
	const style = textLayer.style ?? {};
	const size = Number(style.size) > 0 ? Number(style.size) : 24;
	const color = normalizeColor(style.fill?.color ?? style.fill?.value);
	const font = typeof style.font === "string" && style.font.trim() ? style.font.trim() : "Microsoft YaHei";
	const bold = style.bold ? " b=\"1\"" : "";
	const italics = style.italic ? " i=\"1\"" : "";
	const paras = [];
	for (const para of Array.isArray(textLayer.paras) ? textLayer.paras : []) {
		const runs = [];
		for (const run of Array.isArray(para?.runs) ? para.runs : []) {
			if (typeof run?.text !== "string") continue;
			run.text.split(/\r?\n/).forEach((line, lineIndex) => {
				if (lineIndex > 0) runs.push("<a:br/>");
				if (line.length === 0) return;
				runs.push(`<a:r><a:rPr lang="zh-CN" sz="${Math.round(size * 50)}"${bold}${italics} smtClean="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${escapeXml(font)}"/><a:ea typeface="${escapeXml(font)}"/></a:rPr><a:t>${escapeXml(line)}</a:t></a:r>`);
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
function rectShape(block, index, warnings) {
	const frame = block.frame ?? {};
	const fill = block.fill ?? {};
	const geom = block.geom ?? {};
	const prst = geom.kind === "preset" && geom.prst === "ellipse" ? "ellipse" : "rect";
	if (fill.kind !== "solid") warnings.push(`第 ${index} 个块使用了 ${String(fill.kind ?? "未知")} 填充，导出为纯色回退`);
	const color = normalizeColor(fill.color ?? fill.stops?.[0]?.color ?? "#EDE9FE");
	return `<p:sp><p:nvSpPr><p:cNvPr id="${index}" name="${escapeXml(String(block.name ?? `Shape ${index}`))}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}
function pictureShape(block, index, src, deckDir, media, slideRels, warnings) {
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
		entry = {
			part: `image${media.size + 1}.${ext}`,
			index: media.size + 1
		};
		media.set(path, entry);
	}
	const rid = `rId${slideRels.length + 2}`;
	slideRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${entry.part}"/>`);
	const frame = block.frame ?? {};
	return `<p:pic><p:nvPicPr><p:cNvPr id="${index}" name="${escapeXml(String(block.name ?? `Picture ${index}`))}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(frame.x)}" y="${emu(frame.y)}"/><a:ext cx="${emu(frame.w)}" cy="${emu(frame.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}
function slideXml(page, deckDir, media, warnings) {
	const blocks = Array.isArray(page.blocks) ? page.blocks : [];
	const shapes = [];
	const imageRels = [];
	let id = 2;
	for (const block of blocks) {
		const layers = Array.isArray(block.content) ? block.content : [];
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
		if (block.fill?.kind === "solid" || block.geom?.kind === "preset") shapes.push(rectShape(block, id++, warnings));
	}
	const bg = page.bg?.kind === "solid" ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${normalizeColor(page.bg.color ?? page.bg.fill?.color, "FFFFFF")}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
	if (page.bg && page.bg.kind !== "solid") warnings.push("页面背景不是纯色，导出为白色回退");
	return {
		xml: `${HEADER}
<p:sld ${NS}><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
		rels: `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${imageRels.join("")}</Relationships>`
	};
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
function presentationXml(sldIds) {
	return `${HEADER}
<p:presentation ${NS} saveSubsetFonts="1" autoCompressPictures="0"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIds.join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr><a:lvl1pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl1pPr><a:lvl2pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl2pPr><a:lvl3pPr algn="l"><a:defRPr sz="1800" lang="zh-CN"/></a:lvl3pPr></p:defaultTextStyle></p:presentation>`;
}
function coreXml(title) {
	const now = (/* @__PURE__ */ new Date()).toISOString();
	return `${HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:creator>DSH-PPT</dc:creator><cp:lastModifiedBy>DSH-PPT</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
}
function appXml(pages, paragraphs) {
	return `${HEADER}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>DSH-PPT</Application><PresentationFormat>Widescreen</PresentationFormat><Slides>${pages}</Slides><Paragraphs>${paragraphs}</Paragraphs></Properties>`;
}
/** ZIP with DEFLATE entries; `[Content_Types].xml` is written first, as PowerPoint does. */
function makeZip(entries) {
	const locals = [];
	const central = [];
	let offset = 0;
	const now = /* @__PURE__ */ new Date();
	const dosTime = (now.getHours() << 11 | now.getMinutes() << 5 | Math.floor(now.getSeconds() / 2)) & 65535;
	const dosDate = (now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate()) & 65535;
	for (const entry of entries) {
		const name = Buffer.from(entry.name, "utf8");
		const crc = crc32(entry.data);
		const compressed = deflateRawSync(entry.data);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(67324752, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(2048, 6);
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
		header.writeUInt32LE(33639248, 0);
		header.writeUInt16LE(20, 4);
		header.writeUInt16LE(20, 6);
		header.writeUInt16LE(2048, 8);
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
	end.writeUInt32LE(101010256, 0);
	end.writeUInt16LE(0, 4);
	end.writeUInt16LE(0, 6);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(centralSize, 12);
	end.writeUInt32LE(offset, 16);
	end.writeUInt16LE(0, 20);
	return Buffer.concat([
		...locals,
		...central,
		end
	]);
}
const CRC_TABLE = (() => {
	const table = /* @__PURE__ */ new Uint32Array(256);
	for (let n = 0; n < 256; n += 1) {
		let c = n;
		for (let k = 0; k < 8; k += 1) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();
function crc32(data) {
	let crc = 4294967295;
	for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 255] ^ crc >>> 8;
	return (crc ^ 4294967295) >>> 0;
}
/**
* Builds a native .pptx from deck JSON alone (no source master). Text, solid shapes,
* pictures and solid page backgrounds are supported; richer fills fall back to solid.
*
* The package follows PowerPoint's own scaffold: content-types first, deflate entries, every slide
* related to the blank layout, and presProps/viewProps/tableStyles/docProps present. A schema-valid
* but sparse package makes PowerPoint show its repair dialog even when Open XML validation passes.
*/
async function buildPptxFromDeck(deckDir, outPath) {
	const deck = await readDeckDocument(deckDir);
	const pages = Array.isArray(deck.pages) ? deck.pages : [];
	if (pages.length === 0) throw new Error("deck has no pages");
	const warnings = [];
	const media = /* @__PURE__ */ new Map();
	const entries = [];
	const sldIds = [];
	const slideRels = [];
	let paragraphs = 0;
	pages.forEach((page, index) => {
		const blocks = Array.isArray(page.blocks) ? page.blocks : [];
		for (const block of blocks) paragraphs += Array.isArray(block.content) ? block.content.reduce((sum, layer) => sum + (Array.isArray(layer?.paras) ? layer.paras.length : 0), 0) : 0;
		const slide = slideXml(page, deckDir, media, warnings);
		entries.push({
			name: `ppt/slides/slide${index + 1}.xml`,
			data: Buffer.from(slide.xml, "utf8")
		});
		entries.push({
			name: `ppt/slides/_rels/slide${index + 1}.xml.rels`,
			data: Buffer.from(slide.rels, "utf8")
		});
		sldIds.push(`<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`);
		slideRels.push(`<Relationship Id="rId${index + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`);
	});
	for (const [path, entry] of media) entries.push({
		name: `ppt/media/${entry.part}`,
		data: await readFile(path)
	});
	const imageDefaults = [...new Set([...media.keys()].map((path) => extname(path).toLowerCase().replace(".", "")))].filter((ext) => MIME[ext]).map((ext) => `<Default Extension="${ext}" ContentType="${MIME[ext]}"/>`).join("");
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
		...pages.map((_page, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
	].join("");
	const contentTypes = `${HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageDefaults}${overrides}</Types>`;
	const packageRels = `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
	const presentationRels = `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slideRels.join("")}<Relationship Id="rId${rIdTheme}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId${rIdPres}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId${rIdView}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId${rIdTable}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/></Relationships>`;
	const body = [
		{
			name: "ppt/presentation.xml",
			data: Buffer.from(presentationXml(sldIds), "utf8")
		},
		{
			name: "ppt/_rels/presentation.xml.rels",
			data: Buffer.from(presentationRels, "utf8")
		},
		{
			name: "ppt/presProps.xml",
			data: Buffer.from(PRES_PROPS, "utf8")
		},
		{
			name: "ppt/viewProps.xml",
			data: Buffer.from(VIEW_PROPS, "utf8")
		},
		{
			name: "ppt/tableStyles.xml",
			data: Buffer.from(TABLE_STYLES, "utf8")
		},
		...entries,
		{
			name: "ppt/slideMasters/slideMaster1.xml",
			data: Buffer.from(MASTER, "utf8")
		},
		{
			name: "ppt/slideMasters/_rels/slideMaster1.xml.rels",
			data: Buffer.from(`${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`, "utf8")
		},
		{
			name: "ppt/slideLayouts/slideLayout1.xml",
			data: Buffer.from(LAYOUT, "utf8")
		},
		{
			name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
			data: Buffer.from(`${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`, "utf8")
		},
		{
			name: "ppt/theme/theme1.xml",
			data: Buffer.from(THEME, "utf8")
		},
		{
			name: "docProps/core.xml",
			data: Buffer.from(coreXml(String(deck.name ?? "DSH-PPT")), "utf8")
		},
		{
			name: "docProps/app.xml",
			data: Buffer.from(appXml(pages.length, paragraphs), "utf8")
		}
	];
	const all = [
		{
			name: "[Content_Types].xml",
			data: Buffer.from(contentTypes, "utf8")
		},
		{
			name: "_rels/.rels",
			data: Buffer.from(packageRels, "utf8")
		},
		...body
	];
	await mkdir(dirname(outPath), { recursive: true });
	await writeFile(outPath, makeZip(all));
	return {
		pages: pages.length,
		warnings
	};
}
// src/host/store.ts
function dirsFor(workspace, config) {
	const root = resolve(workspace);
	return {
		root,
		templates: resolve(root, config.templatesDir || "dsh-ppt-out/templates"),
		creations: resolve(root, config.creationsDir || "dsh-ppt-out/creations")
	};
}
/** Rejects a path that would leave its root (including symlink-free `..` tricks). */
function inside(root, candidate) {
	const target = resolve(root, candidate);
	const rel = relative(root, target);
	if (rel === "" || !rel.startsWith("..") && !isAbsolute(rel)) return target;
	return null;
}
async function ensureDirs(dirs) {
	await mkdir(dirs.templates, { recursive: true });
	await mkdir(dirs.creations, { recursive: true });
}
/**
* Caches the resolved directories for this workspace so agents and skills can read the real
* template/creation paths instead of hardcoding a convention.
*/
async function writeWorkspaceManifest(dirs, config) {
	const manifest = join(dirs.root, ".dsh-ppt", "dirs.json");
	await mkdir(dirname(manifest), { recursive: true });
	await writeFile(manifest, JSON.stringify({
		format: "dsh-ppt/workspace",
		workspace: dirs.root,
		root: join(dirs.root, "dsh-ppt-out"),
		templates: dirs.templates,
		creations: dirs.creations,
		templatesDir: config.templatesDir || "dsh-ppt-out/templates",
		creationsDir: config.creationsDir || "dsh-ppt-out/creations",
		manifest,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}, null, 2), "utf8");
	return manifest;
}
async function directorySize(path) {
	let total = 0;
	const stack = [path];
	while (stack.length > 0) {
		const current = stack.pop();
		let entries;
		try {
			entries = await readdir(current, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			const full = join(current, entry.name);
			if (entry.isDirectory()) stack.push(full);
			else if (entry.isFile()) try {
				total += (await stat(full)).size;
			} catch {}
		}
	}
	return total;
}
async function readJson(path) {
	try {
		return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
	} catch {
		return null;
	}
}
async function listTemplates(dirs) {
	const result = [];
	let entries;
	try {
		entries = await readdir(dirs.templates, { withFileTypes: true });
	} catch {
		return result;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const dir = join(dirs.templates, entry.name);
		if (!existsSync(join(dir, "structure.json"))) continue;
		const meta = await readJson(join(dir, "meta.json"));
		const index = await readJson(join(dir, "structure.json"));
		result.push({
			id: entry.name,
			name: typeof meta?.name === "string" ? meta.name : entry.name,
			pages: Array.isArray(index?.pages) ? index.pages.length : 0,
			bytes: await directorySize(dir),
			updatedAt: statSync(dir).mtime.toISOString(),
			source: existsSync(join(dir, "source.pptx"))
		});
	}
	result.sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
	return result;
}
async function listCreations(dirs) {
	const result = [];
	let entries;
	try {
		entries = await readdir(dirs.creations, { withFileTypes: true });
	} catch {
		return result;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const dir = join(dirs.creations, entry.name);
		if (!existsSync(join(dir, "deck", "structure.json"))) continue;
		const meta = await readJson(join(dir, "meta.json"));
		const index = await readJson(join(dir, "deck", "structure.json"));
		result.push({
			id: entry.name,
			name: typeof meta?.name === "string" ? meta.name : entry.name,
			templateId: typeof meta?.templateId === "string" ? meta.templateId : null,
			status: meta?.status === "exported" ? "exported" : "draft",
			pages: Array.isArray(index?.pages) ? index.pages.length : 0,
			updatedAt: statSync(dir).mtime.toISOString(),
			exportPath: typeof meta?.exportPath === "string" ? meta.exportPath : null
		});
	}
	result.sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
	return result;
}
function slugify(name) {
	const slug = name.trim().replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "");
	return slug.length === 0 ? "deck" : slug;
}
/** Creates `creations/<id>/deck` from a template package and writes its meta. */
async function createCreation(dirs, templateId, name) {
	const templateDir = inside(dirs.templates, templateId);
	if (!templateDir || !existsSync(join(templateDir, "structure.json"))) throw new Error(`模板不存在：${templateId}`);
	const slug = slugify(name);
	let id = slug;
	let counter = 2;
	while (existsSync(join(dirs.creations, id))) id = `${slug}-${counter++}`;
	const target = join(dirs.creations, id);
	await mkdir(join(target, "deck"), { recursive: true });
	await cp(templateDir, join(target, "deck"), { recursive: true });
	const templateMeta = await readJson(join(templateDir, "meta.json"));
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const index = await readJson(join(target, "deck", "structure.json"));
	await writeFile(join(target, "meta.json"), JSON.stringify({
		id,
		name,
		templateId,
		templateName: typeof templateMeta?.name === "string" ? templateMeta.name : templateId,
		status: "draft",
		pages: Array.isArray(index?.pages) ? index.pages.length : 0,
		createdAt: now,
		updatedAt: now
	}, null, 2), "utf8");
	return {
		id,
		name,
		templateId,
		status: "draft",
		pages: Array.isArray(index?.pages) ? index.pages.length : 0,
		updatedAt: now,
		exportPath: null
	};
}
async function markExported(creationDir, exportPath) {
	const metaPath = join(creationDir, "meta.json");
	const meta = await readJson(metaPath) ?? {};
	meta.status = "exported";
	meta.exportPath = exportPath;
	meta.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
	await writeFile(metaPath, JSON.stringify(meta, null, 2), "utf8");
}
function safeFileName(name) {
	return basename(name).replace(/[\\/:*?"<>|]+/g, "-");
}
// src/host/routes.ts
const PREFIX = "/dsh-ppt/api";
function send(response, status, body) {
	response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
	response.end(JSON.stringify(body));
}
function readBody(request, limit = 230686720) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let total = 0;
		request.on("data", (chunk) => {
			total += chunk.length;
			if (total > limit) {
				reject(/* @__PURE__ */ new Error("upload too large"));
				request.destroy();
				return;
			}
			chunks.push(chunk);
		});
		request.on("end", () => resolve(Buffer.concat(chunks)));
		request.on("error", reject);
	});
}
function requireWorkspace(url) {
	const workspace = url.searchParams.get("workspace");
	if (!workspace) throw new Error("缺少 workspace 参数");
	const root = resolve(workspace);
	if (!existsSync(root)) throw new Error(`工作区不存在：${root}`);
	return root;
}
/** Registers the panel's same-origin routes; no separate server or port is opened. */
function registerRoutes(ctx, config) {
	const disposers = [];
	const route = (path, handler) => {
		disposers.push(ctx.webServer.register({
			kind: "exact",
			path,
			handler
		}));
	};
	route(`${PREFIX}/state`, (request, response) => {
		(async () => {
			try {
				const workspace = requireWorkspace(new URL(request.url, "http://localhost"));
				const dirs = dirsFor(workspace, config);
				await ensureDirs(dirs);
				send(response, 200, {
					ok: true,
					workspace,
					dirs,
					manifest: await writeWorkspaceManifest(dirs, config),
					cli: resolveCli(config.cliPath),
					templates: await listTemplates(dirs),
					creations: await listCreations(dirs)
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/import`, (request, response) => {
		(async () => {
			const url = new URL(request.url, "http://localhost");
			let temp = null;
			try {
				const workspace = requireWorkspace(url);
				const dirs = dirsFor(workspace, config);
				await ensureDirs(dirs);
				const cli = resolveCli(config.cliPath);
				if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");
				const name = safeFileName(decodeURIComponent(String(request.headers["x-filename"] ?? "template.pptx")));
				if (!name.toLowerCase().endsWith(".pptx")) throw new Error("只支持 .pptx 文件");
				const bytes = await readBody(request);
				if (bytes.length === 0) throw new Error("文件为空");
				temp = join(dirs.root, `.dsh-ppt-import-${Date.now()}.pptx`);
				await writeFile(temp, bytes);
				const slug = slugify(name.replace(/\.pptx$/i, ""));
				let id = slug;
				let counter = 2;
				while (existsSync(join(dirs.templates, id))) id = `${slug}-${counter++}`;
				const target = join(dirs.templates, id);
				const result = await runCli(cli, [
					"template",
					temp,
					"-o",
					target,
					"--name",
					name.replace(/\.pptx$/i, ""),
					"--json"
				], workspace);
				if (!result.ok || !result.json) throw new Error(result.stderr.trim() || `导入失败（退出码 ${result.code}）`);
				const now = (/* @__PURE__ */ new Date()).toISOString();
				await writeFile(join(target, "meta.json"), JSON.stringify({
					id,
					name: name.replace(/\.pptx$/i, ""),
					pages: result.json.pages ?? 0,
					blocks: result.json.blocks ?? 0,
					createdAt: now,
					updatedAt: now
				}, null, 2), "utf8");
				const templates = await listTemplates(dirs);
				send(response, 200, {
					ok: true,
					id,
					template: templates.find((item) => item.id === id) ?? null
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			} finally {
				if (temp) await rm(temp, { force: true }).catch(() => void 0);
			}
		})();
	});
	route(`${PREFIX}/creation`, (request, response) => {
		(async () => {
			try {
				const workspace = requireWorkspace(new URL(request.url, "http://localhost"));
				const body = JSON.parse((await readBody(request)).toString("utf8") || "{}");
				if (!body.templateId) throw new Error("缺少 templateId");
				const dirs = dirsFor(workspace, config);
				await ensureDirs(dirs);
				send(response, 200, {
					ok: true,
					creation: await createCreation(dirs, body.templateId, body.name || body.templateId)
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/export`, (request, response) => {
		(async () => {
			try {
				const workspace = requireWorkspace(new URL(request.url, "http://localhost"));
				const body = JSON.parse((await readBody(request)).toString("utf8") || "{}");
				if (!body.creationId) throw new Error("缺少 creationId");
				const dirs = dirsFor(workspace, config);
				const creationDir = inside(dirs.creations, body.creationId);
				if (!creationDir || !existsSync(join(creationDir, "deck", "structure.json"))) throw new Error(`创作不存在：${body.creationId}`);
				const outPath = body.outPath ? inside(dirs.root, body.outPath) : join(creationDir, `${body.creationId}.pptx`);
				if (!outPath) throw new Error("导出路径必须位于工作区内");
				if (![join(creationDir, "source.pptx"), join(creationDir, "deck", "source.pptx")].some((file) => existsSync(file))) {
					const built = await buildPptxFromDeck(join(creationDir, "deck"), outPath);
					await markExported(creationDir, outPath);
					send(response, 200, {
						ok: true,
						path: outPath,
						pages: built.pages,
						texts: 0,
						images: 0,
						warnings: built.warnings,
						mode: "built"
					});
					return;
				}
				const cli = resolveCli(config.cliPath);
				if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");
				const result = await runCli(cli, [
					"pptx",
					creationDir,
					"-o",
					outPath,
					"--json"
				], workspace);
				if (!result.ok || !result.json) throw new Error(result.stderr.trim() || `导出失败（退出码 ${result.code}）`);
				await markExported(creationDir, outPath);
				send(response, 200, {
					ok: true,
					path: outPath,
					pages: result.json.pages ?? 0,
					texts: result.json.texts ?? 0,
					images: result.json.images ?? 0,
					warnings: result.json.warnings ?? []
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/ask`, (request, response) => {
		(async () => {
			try {
				const body = JSON.parse((await readBody(request)).toString("utf8") || "{}");
				if (!body.prompt) throw new Error("缺少 prompt");
				const agents = ctx.get?.("agents");
				const agent = body.sessionId ? agents?.get?.(body.sessionId) : void 0;
				if (!agent) {
					send(response, 200, {
						ok: false,
						fallback: body.prompt,
						message: "当前会话不可注入，已返回提示词"
					});
					return;
				}
				agent.inject?.({ prompt: body.prompt });
				agent.followup?.();
				send(response, 200, { ok: true });
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/deck`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const dirs = dirsFor(requireWorkspace(url), config);
				const creationId = url.searchParams.get("creationId") ?? "";
				const creationDir = inside(dirs.creations, creationId);
				if (!creationDir || !existsSync(join(creationDir, "deck", "structure.json"))) throw new Error(`创作不存在：${creationId}`);
				const { readFile } = await import("node:fs/promises");
				const index = JSON.parse(await readFile(join(creationDir, "deck", "structure.json"), "utf8"));
				const rows = Array.isArray(index.pages) ? index.pages : [];
				const pages = [];
				for (const row of rows.slice(0, 200)) {
					const file = join(creationDir, "deck", String(row.file ?? ""));
					let blocks = 0;
					const texts = [];
					try {
						const page = JSON.parse(await readFile(file, "utf8"));
						blocks = Array.isArray(page.blocks) ? page.blocks.length : 0;
						for (const block of page.blocks ?? []) {
							for (const layer of block.content ?? []) {
								const shorthand = typeof layer.text === "string" ? layer.text : "";
								const runs = Array.isArray(layer.paras) ? layer.paras.flatMap((paragraph) => (paragraph.runs ?? []).map((run) => run.text ?? "")).join("") : "";
								const value = (shorthand || runs).trim();
								if (value !== "") texts.push(value);
							}
							if (texts.length >= 3) break;
						}
					} catch {}
					pages.push({
						index: row.index ?? pages.length + 1,
						title: row.title ?? "",
						blocks,
						fact: row.fact ?? 0,
						design: row.design ?? 0,
						texts: texts.slice(0, 3)
					});
				}
				send(response, 200, {
					ok: true,
					pages
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/delete`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const dirs = dirsFor(requireWorkspace(url), config);
				const kind = url.searchParams.get("kind");
				const id = url.searchParams.get("id") ?? "";
				const target = inside(kind === "template" ? dirs.templates : dirs.creations, id);
				if (!target || !existsSync(target)) throw new Error("目标不存在");
				await rm(target, {
					recursive: true,
					force: true
				});
				send(response, 200, { ok: true });
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/update`, (request, response) => {
		(async () => {
			try {
				send(response, 200, await checkForUpdate(new URL(request.url, "http://localhost").searchParams.get("force") === "1"));
			} catch (error) {
				send(response, 200, {
					ok: false,
					current: "0.0.0",
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/cover`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const dirs = dirsFor(requireWorkspace(url), config);
				const creation = url.searchParams.get("kind") === "creation";
				const id = url.searchParams.get("id") ?? "";
				const target = inside(creation ? dirs.creations : dirs.templates, id);
				if (!target) throw new Error("非法路径");
				const deckDir = creation ? join(target, "deck") : target;
				const page = Number(url.searchParams.get("page") ?? "1");
				send(response, 200, await readCover(deckDir, Number.isFinite(page) ? page : 1));
			} catch (error) {
				send(response, 200, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/browse`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const workspace = requireWorkspace(url);
				const relativePath = (url.searchParams.get("path") ?? "").replace(/^[\\/]+/, "");
				const target = relativePath === "" ? workspace : inside(workspace, relativePath);
				if (!target || !existsSync(target)) throw new Error("目录不存在");
				const { readdir } = await import("node:fs/promises");
				const entries = [];
				for (const entry of await readdir(target, { withFileTypes: true })) {
					if (!entry.isDirectory()) continue;
					const childPath = relativePath === "" ? entry.name : `${relativePath}/${entry.name}`;
					let count = 0;
					try {
						count = (await readdir(join(target, entry.name))).length;
					} catch {}
					entries.push({
						name: entry.name,
						path: childPath,
						count
					});
				}
				entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
				send(response, 200, {
					ok: true,
					root: workspace,
					current: relativePath,
					parent: relativePath === "" ? null : relativePath.includes("/") ? relativePath.slice(0, relativePath.lastIndexOf("/")) : "",
					entries
				});
			} catch (error) {
				send(response, 200, {
					ok: false,
					root: "",
					current: "",
					parent: null,
					entries: [],
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/template/structure`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const dirs = dirsFor(requireWorkspace(url), config);
				const creation = url.searchParams.get("kind") === "creation";
				const id = url.searchParams.get("id") ?? "";
				const target = inside(creation ? dirs.creations : dirs.templates, id);
				if (!target || !existsSync(target)) throw new Error("模板不存在");
				const deckDir = creation ? join(target, "deck") : target;
				if (request.method === "PUT") {
					await writeDeckDocument(deckDir, JSON.parse((await readBody(request)).toString("utf8")));
					send(response, 200, { ok: true });
					return;
				}
				send(response, 200, await readDeckDocument(deckDir));
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/template/media`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const dirs = dirsFor(requireWorkspace(url), config);
				const creation = url.searchParams.get("kind") === "creation";
				const id = url.searchParams.get("id") ?? "";
				const target = inside(creation ? dirs.creations : dirs.templates, id);
				if (!target || !existsSync(target)) throw new Error("模板不存在");
				const deckDir = creation ? join(target, "deck") : target;
				if (request.method === "POST") {
					const name = decodeURIComponent(String(request.headers["x-filename"] ?? ""));
					if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw new Error("非法文件名");
					const bytes = await readBody(request);
					await saveMediaBytes(deckDir, name, bytes);
					const extension = name.toLowerCase().split(".").pop() ?? "";
					const kind = [
						"mp4",
						"webm",
						"mov",
						"m4v"
					].includes(extension) ? "video" : "image";
					send(response, 200, {
						file: name,
						size: bytes.length,
						kind
					});
					return;
				}
				const file = url.searchParams.get("file") ?? "";
				if (!/^[a-zA-Z0-9._-]+$/.test(file)) throw new Error("非法文件名");
				const path = resolveMediaFile(deckDir, file);
				if (!path) {
					response.writeHead(404);
					response.end();
					return;
				}
				const extension = file.toLowerCase().split(".").pop() ?? "";
				const type = extension === "png" ? "image/png" : extension === "svg" ? "image/svg+xml" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : extension === "mp4" ? "video/mp4" : "image/jpeg";
				const bytes = await readFile(path);
				response.writeHead(200, {
					"content-type": type,
					"cache-control": "no-store"
				});
				response.end(bytes);
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/effects`, (_request, response) => {
		(async () => {
			try {
				const readJson = async (name) => JSON.parse(await readFile(join(RESOURCES, "dbjson", name), "utf8"));
				const animationsDoc = await readJson("animations.effects.json");
				const visualDoc = await readJson("visual.effects.json");
				const animations = (animationsDoc.effects ?? []).filter((effect) => effect.kind !== "transition");
				const transitions = (animationsDoc.effects ?? []).filter((effect) => effect.kind === "transition");
				send(response, 200, {
					spec: animationsDoc.spec ?? "pptx-effects/2",
					animations,
					transitions,
					visual: visualDoc.effects ?? []
				});
			} catch (error) {
				send(response, 404, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	route(`${PREFIX}/settings`, (request, response) => {
		(async () => {
			if (request.method === "GET") {
				send(response, 200, {
					ok: true,
					config
				});
				return;
			}
			try {
				const requestedWorkspace = new URL(request.url, "http://localhost").searchParams.get("workspace");
				const patch = JSON.parse((await readBody(request)).toString("utf8") || "{}");
				const entry = ctx.fiber?.entry;
				const editor = ctx.get?.("configEditor");
				if (!entry || !editor?.edit) {
					Object.assign(config, patch);
					send(response, 200, {
						ok: true,
						config,
						warning: "配置未能持久化（缺少 configEditor），仅本次生效"
					});
					return;
				}
				const next = await editor.edit(entry, (current) => ({
					...current,
					...patch
				}));
				Object.assign(config, next ?? patch);
				if (requestedWorkspace) await writeWorkspaceManifest(dirsFor(requestedWorkspace, config), config);
				send(response, 200, {
					ok: true,
					config
				});
			} catch (error) {
				send(response, 400, {
					ok: false,
					message: messageOf(error)
				});
			}
		})();
	});
	return disposers;
}
function messageOf(error) {
	return error instanceof Error ? error.message : String(error);
}
// src/host/skill.ts
const HERE = dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = join(HERE, "..", "resources", "skills");
const APPENDIX = `

## DSH-PPT 插件工作流（本会话可用）

- **模板目录**：\`<templates>/<id>/\`（\`<templates>\` 从 \`<workspace>/.dsh-ppt/dirs.json\` 读，不要猜路径；含结构 JSON + design 文档 + assets/design + source.pptx）。
- **创作目录**：\`<creations>/<id>/deck/\`（\`<creations>\` 同上），只改这里的 \`slides/NN.json\`。
- **改内容的规则**：只改 \`fact\` 块（文字/图片/数字）；\`design\` 装饰块保留，最多清空内容或挪位置，不要删除；不要引入新的字号/间距体系；页数变化时同步改 \`structure.json\` 的 \`pages\` 行。
- **导出**：\`dsh_ppt_export\`（或面板「导出 PPTX」）；有 source.pptx 走克隆回填，自由模式走 JSON 构建器；不要自己操作 PowerPoint。
- **校验**：导出前可跑 \`pptx2html check <creation>/deck\`；有错先修 JSON。
- **不要**重写 \`structure.json\` 的 \`canvas\`，不要伪造 \`source.pptx\`。`;
function parseFrontmatter(raw) {
	const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
	if (!match) return {
		name: "dsh-ppt",
		description: "Create PowerPoint decks from DSH-PPT templates.",
		body: raw.trim()
	};
	let name = "dsh-ppt";
	let description = "Create PowerPoint decks from DSH-PPT templates.";
	for (const line of (match[1] ?? "").split(/\r?\n/)) {
		const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
		if (!kv) continue;
		const value = (kv[2] ?? "").trim().replace(/^["']|["']$/g, "");
		if (kv[1] === "name" && value) name = value;
		if (kv[1] === "description" && value) description = value;
	}
	return {
		name,
		description,
		body: (match[2] ?? "").trim()
	};
}
/** Every `resources/skills/<folder>/SKILL.md` is one bundled skill; the folder name is only a locator. */
async function discoverSkills() {
	if (!existsSync(SKILLS_DIR)) return [];
	const found = [];
	for (const entry of await readdir(SKILLS_DIR, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const directory = join(SKILLS_DIR, entry.name);
		const file = join(directory, "SKILL.md");
		if (!existsSync(file)) continue;
		const parsed = parseFrontmatter(await readFile(file, "utf8"));
		found.push({
			...parsed,
			file,
			directory
		});
	}
	found.sort((a, b) => a.name.localeCompare(b.name));
	return found;
}
const APPENDICES = { "dsh-ppt": APPENDIX };
const candidateOf = (skill) => ({
	name: skill.name,
	description: skill.description,
	path: skill.file,
	invocation: {
		modelInvocable: true,
		userInvocable: true
	},
	provider: "dsh-ppt",
	source: "bundled",
	resourceBase: {
		kind: "directory",
		path: skill.directory
	},
	rank: 900,
	locator: skill.file,
	metadata: {}
});
function registerSkill(ctx) {
	let cache = null;
	const load = async () => {
		if (!cache) cache = await discoverSkills();
		return cache;
	};
	return ctx.skills.registerProvider(() => ({
		name: "dsh-ppt",
		async list() {
			return (await load()).map(candidateOf);
		},
		async get(candidate) {
			const skills = await load();
			const skill = skills.find((item) => item.name === candidate?.name) ?? skills[0];
			if (!skill) throw new Error("DSH-PPT 没有内置 skill");
			const parsed = parseFrontmatter(await readFile(skill.file, "utf8"));
			return {
				name: parsed.name || skill.name,
				description: parsed.description || skill.description,
				path: skill.file,
				invocation: {
					modelInvocable: true,
					userInvocable: true
				},
				provider: "dsh-ppt",
				source: "bundled",
				resourceBase: {
					kind: "directory",
					path: skill.directory
				},
				content: `${parsed.body}${APPENDICES[skill.name] ?? ""}`,
				metadata: {}
			};
		}
	}));
}
// src/host/tools.ts
function workspaceOf(ctx, args, exec) {
	if (typeof args.workspace === "string" && args.workspace.trim() !== "") return args.workspace.trim();
	const directory = ctx.get?.("workingDirectory");
	const session = exec.agent?.session;
	if (session && typeof directory?.get === "function") try {
		const value = directory.get(session);
		if (typeof value === "string" && value.trim() !== "") return value;
	} catch {}
	if (typeof directory?.defaultDirectory === "string" && directory.defaultDirectory.trim() !== "") return directory.defaultDirectory;
	throw new Error("无法确定当前工作区，请传 workspace");
}
function registerTools(ctx, config) {
	const disposers = [];
	const tool = (definition) => {
		disposers.push(ctx.tools.register(definition));
	};
	tool({
		name: "dsh_ppt_templates",
		description: "List DSH-PPT template packages and creations in the workspace's dsh-ppt-out folder.",
		parameters: { workspace: {
			type: "string",
			description: "Optional absolute workspace directory."
		} },
		isConcurrencySafe: () => true,
		execute: async (args, exec) => {
			const workspace = workspaceOf(ctx, args, exec);
			const dirs = dirsFor(workspace, config);
			await ensureDirs(dirs);
			const manifest = await writeWorkspaceManifest(dirs, config);
			return {
				ok: true,
				workspace,
				dirs: {
					root: dirs.root,
					templates: dirs.templates,
					creations: dirs.creations
				},
				manifest,
				templates: await listTemplates(dirs),
				creations: await listCreations(dirs)
			};
		}
	});
	tool({
		name: "dsh_ppt_import",
		description: "Import a .pptx as a DSH-PPT template (structure JSON + field guides + decoration assets + source.pptx) into dsh-ppt-out/templates.",
		parameters: {
			pptx: {
				type: "string",
				description: "Absolute path of the .pptx file."
			},
			name: {
				type: "string",
				description: "Optional template name (defaults to the file name)."
			},
			workspace: {
				type: "string",
				description: "Optional absolute workspace directory."
			}
		},
		isConcurrencySafe: () => false,
		execute: async (args, exec) => {
			const workspace = workspaceOf(ctx, args, exec);
			const dirs = dirsFor(workspace, config);
			await ensureDirs(dirs);
			const cli = resolveCli(config.cliPath);
			if (!cli) throw new Error("找不到 pptx2html 可执行文件");
			const name = args.name ?? "template";
			const slug = name.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "template";
			let id = slug;
			let counter = 2;
			while (existsSync(join(dirs.templates, id))) id = `${slug}-${counter++}`;
			const target = join(dirs.templates, id);
			const result = await runCli(cli, [
				"template",
				args.pptx,
				"-o",
				target,
				"--name",
				name,
				"--json"
			], workspace);
			if (!result.ok) throw new Error(result.stderr.trim() || "导入失败");
			return {
				ok: true,
				id,
				dir: target,
				pages: result.json?.pages ?? 0
			};
		}
	});
	tool({
		name: "dsh_ppt_create",
		description: "Create a new deck (creation) from a DSH-PPT template; the deck lives in dsh-ppt-out/creations/<id>/deck.",
		parameters: {
			templateId: {
				type: "string",
				description: "Template id from dsh_ppt_templates."
			},
			name: {
				type: "string",
				description: "Creation name."
			},
			workspace: {
				type: "string",
				description: "Optional absolute workspace directory."
			}
		},
		isConcurrencySafe: () => false,
		execute: async (args, exec) => {
			const dirs = dirsFor(workspaceOf(ctx, args, exec), config);
			await ensureDirs(dirs);
			const creation = await createCreation(dirs, args.templateId, args.name);
			return {
				ok: true,
				creation,
				deckDir: join(dirs.creations, creation.id, "deck")
			};
		}
	});
	tool({
		name: "dsh_ppt_export",
		description: "Export a creation as a native .pptx by cloning its source.pptx and replacing text/images from the deck JSON.",
		parameters: {
			creationId: {
				type: "string",
				description: "Creation id from dsh_ppt_templates."
			},
			outPath: {
				type: "string",
				description: "Optional absolute output path inside the workspace."
			},
			workspace: {
				type: "string",
				description: "Optional absolute workspace directory."
			}
		},
		isConcurrencySafe: () => false,
		execute: async (args, exec) => {
			const workspace = workspaceOf(ctx, args, exec);
			const dirs = dirsFor(workspace, config);
			const creationDir = inside(dirs.creations, args.creationId);
			if (!creationDir) throw new Error(`创作不存在：${args.creationId}`);
			const out = args.outPath ? inside(dirs.root, args.outPath) : join(creationDir, `${args.creationId}.pptx`);
			if (!out) throw new Error("导出路径必须位于工作区内");
			if (![join(creationDir, "source.pptx"), join(creationDir, "deck", "source.pptx")].some((file) => existsSync(file))) {
				const built = await buildPptxFromDeck(join(creationDir, "deck"), out);
				await markExported(creationDir, out);
				return {
					ok: true,
					path: out,
					pages: built.pages,
					warnings: built.warnings,
					mode: "built"
				};
			}
			const cli = resolveCli(config.cliPath);
			if (!cli) throw new Error("找不到 pptx2html 可执行文件");
			const result = await runCli(cli, [
				"pptx",
				creationDir,
				"-o",
				out,
				"--json"
			], workspace);
			if (!result.ok) throw new Error(result.stderr.trim() || "导出失败");
			await markExported(creationDir, out);
			return {
				ok: true,
				path: out,
				pages: result.json?.pages ?? 0,
				warnings: result.json?.warnings ?? []
			};
		}
	});
	return disposers;
}
// src/host/index.ts
function apply(ctx, config = {}) {
	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => {
			const disposers = registerRoutes(webCtx, config);
			return () => {
				for (const dispose of disposers) dispose();
			};
		}, "dsh-ppt: routes");
	});
	ctx.inject(["tools"], (toolsCtx) => {
		const disposers = registerTools(toolsCtx, config);
		try {
			toolsCtx.effect(() => () => {
				for (const dispose of disposers) dispose();
			}, "dsh-ppt: tools");
		} finally {}
	});
	ctx.inject(["skills"], (skillsCtx) => {
		skillsCtx.effect(() => registerSkill(skillsCtx), "dsh-ppt: skill");
	});
}
export { apply };
