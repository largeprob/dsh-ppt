import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { deleteItem, formatBytes, importPptx, loadState, type DshPptState, type TemplateInfo } from "../api";
import { CoverImage } from "../CoverImage";
import { TemplateWorkspace } from "../TemplateWorkspace";
import { useAdmin } from "../context";

type Filter = "all" | "source" | "recent";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "source", label: "含母版" },
  { id: "recent", label: "最近导入" },
];

export default function TemplatesPage() {
  const { workspace, openTemplateDraft } = useAdmin();
  const [state, setState] = useState<DshPptState | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [opened, setOpened] = useState<TemplateInfo | null>(null);
  const [menuClosing, setMenuClosing] = useState(false);

  const closeMenu = () => {
    if (menuFor === null) return;
    setMenuClosing(true);
    window.setTimeout(() => {
      setMenuFor(null);
      setMenuClosing(false);
    }, 150);
  };

  useEffect(() => {
    if (menuFor === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".aip-menu") && !target.closest(".kebab")) closeMenu();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuFor]);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastToast = useRef("已导入");

  const showToast = (message: string) => {
    lastToast.current = message;
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; name: string } | null>(null);

  const refresh = useCallback(async (): Promise<DshPptState | null> => {
    try {
      const next = await loadState(workspace);
      setState(next);
      setError(null);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      return null;
    }
  }, [workspace]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const items = useMemo(() => {
    let list = state?.templates ?? [];
    if (filter === "source") list = list.filter((item) => item.source);
    if (filter === "recent") list = [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const needle = query.trim().toLowerCase();
    if (needle) list = list.filter((item) => item.name.toLowerCase().includes(needle));
    return list;
  }, [state, filter, query]);

  const importFiles = async (files: File[]) => {
    const queue = files.filter((file) => /\.pptx$/i.test(file.name));
    const skipped = files.length - queue.length;
    if (queue.length === 0) {
      setError("请选择 .pptx 文件");
      return;
    }

    setBusy("import");
    setError(null);
    const importedIds: string[] = [];
    const failures: Array<{ name: string; message: string }> = [];

    try {
      for (let index = 0; index < queue.length; index += 1) {
        const file = queue[index];
        setImportProgress({ current: index + 1, total: queue.length, name: file.name });
        try {
          const result = await importPptx(workspace, file);
          importedIds.push(result.id);
        } catch (err) {
          failures.push({ name: file.name, message: err instanceof Error ? err.message : "导入失败" });
        }
      }

      const next = await refresh();
      const names = importedIds.map((id) => next?.templates.find((item) => item.id === id)?.name ?? id);
      if (importedIds.length === 1 && failures.length === 0 && skipped === 0) {
        showToast(`已导入模板「${names[0]}」`);
      } else if (importedIds.length > 0) {
        const skippedNote = skipped > 0 ? `，跳过 ${skipped} 个非 .pptx` : "";
        showToast(`已导入 ${importedIds.length} 个模板${failures.length ? `，${failures.length} 个失败` : ""}${skippedNote}`);
      }
      if (failures.length > 0) {
        const detail = failures.slice(0, 3).map((item) => `${item.name}（${item.message}）`).join("；");
        setError(`导入失败：${detail}${failures.length > 3 ? " …" : ""}`);
      }
    } finally {
      setImportProgress(null);
      setBusy(null);
    }
  };

  const useTemplate = (template: TemplateInfo) => {
    setError(null);
    if (!openTemplateDraft(template.id)) {
      setError("请在下方对话框输入 /dsh-ppt 使用此模板来创建 PPT，并带上模板 ID");
      return;
    }
    showToast("已填入对话框：使用此模板创建 PPT");
  };

  const removeTemplate = async (template: TemplateInfo) => {
    if (!window.confirm(`删除模板「${template.name}」？`)) return;
    setBusy(`delete:${template.id}`);
    try {
      await deleteItem(workspace, "template", template.id);
      showToast("已删除模板");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setBusy(null);
    }
  };

  if (opened) {
    return (
      <TemplateWorkspace
        template={opened}
        onBack={() => setOpened(null)}
        onChanged={() => void refresh()}
      />
    );
  }

  return (
    <>
      <div className="aip-page-head">
        <div>
          <h1>我的模板</h1>
          <p className="sub">
            导入 .pptx（可多选）就得到可复用模板；共 <b>{state?.templates.length ?? 0}</b> 个模板
          </p>
        </div>
        <div className="aip-head-actions">
          <button type="button" className="aip-btn aip-btn-ghost" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v10M8 10l4 4 4-4" />
              <path d="M4 17v2.5h16V17" />
            </svg>
            {busy === "import" ? "正在导入…" : "导入模板"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".pptx,.pptm"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) void importFiles(files);
            }}
          />
        </div>
      </div>

      {error ? <div className="aip-note error">{error}</div> : null}
      {state && !state.cli ? <div className="aip-note warn">还没找到 pptx2html，请到「设置 → 命令」里指定路径。</div> : null}

      <div className="aip-tpl-bar">
        <div className="aip-chips" role="group" aria-label="模板分类">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`aip-chip-filter${filter === item.id ? " active" : ""}`}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="aip-tools">
          <label className="aip-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.4" />
              <path d="m16 16 4 4" />
            </svg>
            <input type="search" placeholder="搜索模板..." aria-label="搜索模板" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="aip-empty">{state && state.templates.length === 0 ? "还没有模板。点「导入模板」选一份 .pptx。" : "没有匹配的模板。"}</div>
      ) : (
        <div className="aip-grid" key={`${filter}|${query}`}>
          {items.map((template, index) => (
            <article key={template.id} className="aip-card" style={{ "--aip-i": index } as CSSProperties} role="button" tabIndex={0} onClick={() => setOpened(template)} onKeyDown={(event) => event.key === "Enter" && setOpened(template)}>
              <div className="thumb">
                <CoverImage workspace={workspace} kind="template" id={template.id} index={index} alt={`《${template.name}》封面`} />
                <span className="aip-chip">模板</span>
                <button type="button" className="use" disabled={busy !== null} onClick={(event) => { event.stopPropagation(); useTemplate(template); }}>
                  → 使用此模板
                </button>
              </div>
              <h3 title={template.name}>{template.name}</h3>
              <p className="tmeta">
                <span className="badge">{template.pages} 页</span>
                <span className="dot" aria-hidden="true" />
                {formatBytes(template.bytes)}
                <span className="dot" aria-hidden="true" />
                {template.source ? "含母版" : "无母版"}
              </p>
              <button
                type="button"
                className="kebab"
                aria-label="更多操作"
                onClick={(event) => {
                  event.stopPropagation();
                  if (menuFor === template.id) closeMenu();
                  else {
                    setMenuClosing(false);
                    setMenuFor(template.id);
                  }
                }}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="5.4" r="1.7" />
                  <circle cx="12" cy="12" r="1.7" />
                  <circle cx="12" cy="18.6" r="1.7" />
                </svg>
              </button>
              {menuFor === template.id ? (
                <ul className={`aip-menu${menuClosing ? " closing" : ""}`} role="menu" onClick={(event) => event.stopPropagation()}>
                  <li>
                    <button type="button" onClick={() => { closeMenu(); useTemplate(template); }}>用它新建创作</button>
                  </li>
                  <li>
                    <button type="button" className="danger" onClick={() => { closeMenu(); void removeTemplate(template); }}>删除模板</button>
                  </li>
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {busy === "import" ? (
        <div className="aip-loading" role="status" aria-live="polite">
          <div className="aip-loading-card">
            <span className="aip-spinner" aria-hidden="true" />
            <span className="aip-loading-text">
              {importProgress
                ? `正在导入 ${importProgress.current}/${importProgress.total} · ${importProgress.name}`
                : "正在导入并生成页面结构…"}
            </span>
          </div>
        </div>
      ) : null}

      <div className={`aip-toast${toast ? " show" : ""}`} role="status" aria-live="polite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 12.5 9 17l10-10" />
        </svg>
        <span>{toast ?? lastToast.current}</span>
      </div>
    </>
  );
}