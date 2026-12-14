import { chmodSync, existsSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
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
// src/host/reveal.ts
/**
* Reveals a file in the desktop file manager ("打开文件所在文件夹").
*
* The panel is a web page, so it cannot launch Explorer/Finder by itself; the local HTTP handler does
* it on the same machine. Callers must pass a path already validated as inside the workspace.
*/
/** Opens the containing folder and selects the file when the platform supports it. */
function revealInFileManager(target) {
	const [command, args] = process.platform === "win32" ? ["explorer.exe", [`/select,${target}`]] : process.platform === "darwin" ? ["open", ["-R", target]] : ["xdg-open", [dirname(target)]];
	const child = spawn(command, args, {
		detached: true,
		stdio: "ignore"
	});
	child.on("error", () => {});
	child.unref();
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
					mode: result.json.mode ?? "cloned",
					pages: result.json.pages ?? 0,
					texts: result.json.texts ?? 0,
					images: result.json.images ?? 0,
					charts: result.json.charts ?? 0,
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
	route(`${PREFIX}/reveal`, (request, response) => {
		(async () => {
			try {
				const url = new URL(request.url, "http://localhost");
				const target = inside(dirsFor(requireWorkspace(url), config).root, url.searchParams.get("path") ?? "");
				if (!target) throw new Error("路径必须位于工作区内");
				if (!existsSync(target)) throw new Error("文件不存在，可能已被移动或删除");
				revealInFileManager(target);
				send(response, 200, {
					ok: true,
					path: target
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
		description: "Export a creation as a native .pptx. The pptx2html CLI writes it: it clones source.pptx and replaces text/images when the creation has a master, and builds the deck from JSON when it does not. Charts are written as native, editable PowerPoint charts either way.",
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
			const cli = resolveCli(config.cliPath);
			if (!cli) throw new Error("找不到 pptx2html 可执行文件（在设置里指定路径）");
			const result = await runCli(cli, [
				"pptx",
				creationDir,
				"-o",
				out,
				"--json"
			], workspace);
			if (!result.ok) throw new Error(result.stderr.trim() || "导出失败");
			await markExported(creationDir, out);
			const json = result.json ?? {};
			return {
				ok: true,
				path: out,
				mode: json.mode ?? "cloned",
				pages: json.pages ?? 0,
				charts: json.charts ?? 0,
				warnings: json.warnings ?? []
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
