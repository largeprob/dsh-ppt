import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

import { askAgent, deleteItem, exportCreation, loadState, type CreationInfo, type DshPptState } from "../api";
import { asset, thumb } from "../assets";
import { ExportSuccessModal } from "../components/ExportSuccessModal";
import { DeckWorkspace } from "../TemplateWorkspace";
import { useAdmin } from "../context";

type Sort = "recent" | "oldest" | "name";

const PAGE_SIZE = 8;

export default function CreationsPage() {
  const { workspace, sessionId, navigate, openCreateDraft, overlay } = useAdmin();
  const [state, setState] = useState<DshPptState | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [page, setPage] = useState(1);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [menuClosing, setMenuClosing] = useState(false);
  const [opened, setOpened] = useState<CreationInfo | null>(null);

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
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await loadState(workspace));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    }
  }, [workspace]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const items = useMemo(() => {
    const list = (state?.creations ?? []).filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()));
    const sorted = [...list];
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    else if (sort === "oldest") sorted.sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
    else sorted.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    return sorted;
  }, [state, query, sort]);

  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const run = async (action: string, task: () => Promise<string | null>) => {
    setBusy(action);
    setError(null);
    setNotice(null);
    try {
      const message = await task();
      if (message) setNotice(message);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(null);
    }
  };

  const exportOne = (creation: CreationInfo) =>
    run(`export:${creation.id}`, async () => {
      const result = await exportCreation(workspace, creation.id);
      overlay.show(
        <ExportSuccessModal
          workspace={workspace}
          name={creation.name}
          path={result.path}
          pages={result.pages}
          warnings={(result.warnings ?? []).length}
          onClose={overlay.hide}
        />,
      );
      // The success state is the dialog, so the page keeps no inline banner for it.
      return null;
    });

  // The dialog lives in the panel overlay; leaving this page must not leave it floating.
  useEffect(() => () => overlay.hide(), [overlay]);

  const askOne = (creation: CreationInfo) => {
    const pageText = window.prompt(`「${creation.name}」：要改第几页？`, "1");
    if (!pageText) return;
    const instruction = window.prompt(`第 ${pageText} 页要改成什么？（会发给当前会话的 AI）`, "");
    if (!instruction) return;
    const dir = `${state?.dirs.creations}\\${creation.id}`;
    const prompt =
      `请在创作「${creation.name}」的 deck 目录 ${dir}\\deck 中修改第 ${pageText} 页：${instruction}。\n` +
      `只改 fact 块（文字/数字/图片），design 装饰块保留；不要改 canvas、不要删页。\n` +
      `只编辑 slides/*.json：不要打开或自动化 PowerPoint/Keynote/WPS，也不要直接改 .pptx。` +
      `改完在面板点「导出 PPTX」，或调用 dsh_ppt_export 由插件生成 .pptx`;
    void run(`ask:${creation.id}`, async () => {
      const result = await askAgent(sessionId, prompt);
      if (result.ok) return "已把修改要求发到当前会话，切回聊天查看。";
      await navigator.clipboard.writeText(result.fallback ?? prompt).catch(() => undefined);
      return "当前会话不可注入，提示词已复制到剪贴板。";
    });
  };

  const removeOne = (creation: CreationInfo) => {
    if (!window.confirm(`删除创作「${creation.name}」？`)) return;
    void run(`delete:${creation.id}`, async () => {
      await deleteItem(workspace, "creation", creation.id);
      return "已删除创作";
    });
  };

  if (opened) {
    return (
      <DeckWorkspace
        kind="creation"
        deck={{ id: opened.id, name: opened.name, pages: opened.pages, bytes: 0, updatedAt: opened.updatedAt }}
        onBack={() => {
          setOpened(null);
          void refresh();
        }}
      />
    );
  }

  return (
    <>
      <section className="aip-banner">
        <div className="aip-banner-bg" style={{ backgroundImage: `url(${asset("banner-bg.jpg")})` }} aria-hidden="true" />
        <h1>开启你的 AI 创作之旅</h1>
        <p>基于模板一键生成精美 PPT，让创意更简单</p>
        <button
          type="button"
          className="aip-btn-create"
          onClick={() => {
            if (!openCreateDraft()) {
              setNotice("请在下方对话框输入 /dsh-ppt 帮我创建PPT");
            }
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#fff" d="M12 1.6c.5 4.7 2.4 7.1 6.9 7.6v.5c-4.5.5-6.4 2.9-6.9 7.6h-.5c-.5-4.7-2.4-7.1-6.9-7.6v-.5c4.5-.5 6.4-2.9 6.9-7.6Z" />
          </svg>
          <span>立即创建</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15M13 5.5 19.8 12 13 18.5" />
          </svg>
        </button>
      </section>

      {error ? <div className="aip-note error">{error}</div> : null}
      {notice ? <div className="aip-note ok">{notice}</div> : null}

      <section aria-labelledby="works-title">
        <div className="aip-works-head">
          <div className="aip-works-title">
            <i aria-hidden="true" />
            <h2 id="works-title">我的创作</h2>
          </div>
          <div className="aip-tools">
            <label className="aip-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="6.4" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                type="search"
                placeholder="搜索我的作品..."
                aria-label="搜索我的作品"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <button
              type="button"
              className="aip-sort"
              onClick={() => setSort(sort === "recent" ? "oldest" : sort === "oldest" ? "name" : "recent")}
              title="切换排序"
            >
              <span>{sort === "recent" ? "最近创建" : sort === "oldest" ? "最早创建" : "按名称"}</span>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 8l5 5 5-5" />
              </svg>
            </button>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="aip-empty">
            {state && state.creations.length === 0 ? "还没有创作。去「我的模板」选一个模板新建一份。" : "没有匹配的创作。"}
          </div>
        ) : (
          <div className="aip-grid">
            {visible.map((creation, index) => (
              <article
                key={creation.id}
                className="aip-card"
                style={{ "--aip-i": index } as CSSProperties}
                role="button"
                tabIndex={0}
                title="打开工作台"
                onClick={() => setOpened(creation)}
                onKeyDown={(event) => event.key === "Enter" && setOpened(creation)}
              >
                <div className="thumb" onClick={() => setOpened(creation)}>
                  <img src={thumb(index + (current - 1) * PAGE_SIZE)} alt={`《${creation.name}》封面`} />
                  <span className="aip-chip">PPT</span>
                </div>
                <h3 title={creation.name}>{creation.name}</h3>
                <p className="meta">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.6" />
                    <path d="M12 7.4V12l3 1.8" />
                  </svg>
                  {new Date(creation.updatedAt).toLocaleString("zh-CN", { hour12: false }).replace(/\//g, "-")}
                </p>
                <button
                  type="button"
                  className="kebab"
                  aria-label="更多操作"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (menuFor === creation.id) closeMenu();
                    else {
                      setMenuClosing(false);
                      setMenuFor(creation.id);
                    }
                  }}
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="12" cy="5.4" r="1.7" />
                    <circle cx="12" cy="12" r="1.7" />
                    <circle cx="12" cy="18.6" r="1.7" />
                  </svg>
                </button>
                {menuFor === creation.id ? (
                  <ul className={`aip-menu${menuClosing ? " closing" : ""}`} role="menu" onClick={(event) => event.stopPropagation()}>
                    <li>
                      <button type="button" onClick={() => { closeMenu(); askOne(creation); }}>让 AI 修改</button>
                    </li>
                    <li>
                      <button type="button" disabled={busy !== null} onClick={() => { closeMenu(); void exportOne(creation); }}>
                        {busy === `export:${creation.id}` ? "导出中…" : "导出 PPTX"}
                      </button>
                    </li>
                    <li>
                      <button type="button" className="danger" onClick={() => { closeMenu(); removeOne(creation); }}>删除</button>
                    </li>
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        )}

        {pages > 1 ? (
          <nav className="aip-pagination" aria-label="分页">
            <button type="button" className="aip-pg" onClick={() => setPage(Math.max(1, current - 1))} disabled={current === 1}>
              ‹
            </button>
            {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
              <button key={number} type="button" className={`aip-pg${number === current ? " active" : ""}`} onClick={() => setPage(number)}>
                {number}
              </button>
            ))}
            <button type="button" className="aip-pg" onClick={() => setPage(Math.min(pages, current + 1))} disabled={current === pages}>
              ›
            </button>
          </nav>
        ) : null}
      </section>
    </>
  );
}
