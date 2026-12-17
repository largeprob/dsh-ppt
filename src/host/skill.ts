import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// Skills live in the repo/package root's skills/ directory: the same Agent Skills folder that other
// platforms install from (README: "在其他 Agent 平台中使用（Agent Skills）").
const SKILLS_DIR = join(HERE, "..", "skills");

const APPENDIX = `

## DSH-PPT 插件工作流（本会话可用）

- **模板目录**：\`<templates>/<id>/\`（\`<templates>\` 从 \`<workspace>/.dsh-ppt/dirs.json\` 读，不要猜路径；含结构 JSON + design 文档 + assets/design + source.pptx）。
- **创作目录**：\`<creations>/<id>/deck/\`（\`<creations>\` 同上），只改这里的 \`slides/NN.json\`。
- **改内容的规则**：只改 \`fact\` 块（文字/图片/数字）；\`design\` 装饰块保留，最多清空内容或挪位置，不要删除；不要引入新的字号/间距体系；页数变化时同步改 \`structure.json\` 的 \`pages\` 行。
- **导出**：\`dsh_ppt_export\`（或面板「导出 PPTX」）；有 source.pptx 走克隆回填，自由模式走 JSON 构建器；不要自己操作 PowerPoint。
- **校验**：导出前可跑 \`pptx2html check <creation>/deck\`；有错先修 JSON。
- **不要**重写 \`structure.json\` 的 \`canvas\`，不要伪造 \`source.pptx\`。`;

function parseFrontmatter(raw: string): { name: string; description: string; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { name: "dsh-ppt", description: "Create PowerPoint decks from DSH-PPT templates.", body: raw.trim() };
  }
  let name = "dsh-ppt";
  let description = "Create PowerPoint decks from DSH-PPT templates.";
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const value = (kv[2] ?? "").trim().replace(/^["']|["']$/g, "");
    if (kv[1] === "name" && value) name = value;
    if (kv[1] === "description" && value) description = value;
  }
  return { name, description, body: (match[2] ?? "").trim() };
}

type BundledSkill = {
  name: string;
  description: string;
  body: string;
  file: string;
  directory: string;
};

/** Every root `skills/<folder>/SKILL.md` is one bundled skill; the folder name is only a locator. */
async function discoverSkills(): Promise<BundledSkill[]> {
  if (!existsSync(SKILLS_DIR)) return [];
  const found: BundledSkill[] = [];
  for (const entry of await readdir(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = join(SKILLS_DIR, entry.name);
    const file = join(directory, "SKILL.md");
    if (!existsSync(file)) continue;
    const parsed = parseFrontmatter(await readFile(file, "utf8"));
    found.push({ ...parsed, file, directory });
  }
  found.sort((a, b) => a.name.localeCompare(b.name));
  return found;
}

const APPENDICES: Record<string, string> = { "dsh-ppt": APPENDIX };

const candidateOf = (skill: BundledSkill) => ({
  name: skill.name,
  description: skill.description,
  path: skill.file,
  invocation: { modelInvocable: true, userInvocable: true },
  provider: "dsh-ppt",
  source: "bundled",
  resourceBase: { kind: "directory", path: skill.directory },
  rank: 900,
  locator: skill.file,
  metadata: {},
});

export function registerSkill(ctx: any): () => void {
  let cache: BundledSkill[] | null = null;
  const load = async (): Promise<BundledSkill[]> => {
    if (!cache) cache = await discoverSkills();
    return cache;
  };

  return ctx.skills.registerProvider(() => ({
    name: "dsh-ppt",
    async list() {
      return (await load()).map(candidateOf);
    },
    async get(candidate: any) {
      const skills = await load();
      const skill = skills.find((item) => item.name === candidate?.name) ?? skills[0];
      if (!skill) throw new Error("DSH-PPT 没有内置 skill");
      // Read the file on every call so edits to SKILL.md show up without reloading the plugin.
      const parsed = parseFrontmatter(await readFile(skill.file, "utf8"));
      return {
        name: parsed.name || skill.name,
        description: parsed.description || skill.description,
        path: skill.file,
        invocation: { modelInvocable: true, userInvocable: true },
        provider: "dsh-ppt",
        source: "bundled",
        resourceBase: { kind: "directory", path: skill.directory },
        content: `${parsed.body}${APPENDICES[skill.name] ?? ""}`,
        metadata: {},
      };
    },
  }));
}