import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { browse, loadSettings, saveSettings, type BrowseResult } from "../api";
import { useAdmin } from "../context";

type Tab = "dirs" | "about";
type DirKind = "templates" | "creations" | "workspace";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "dirs", label: "存储目录" },
  { id: "about", label: "关于" },
];

const FOLDER_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.2l1.8 2.1h8a2 2 0 0 1 2 2v8.9a1.5 1.5 0 0 1-1.5 1.5h-13a1.5 1.5 0 0 1-1.5-1.5z" />
  </svg>
);

const joinPath = (root: string, relative: string): string => {
  const base = root.replace(/[\\/]+$/, "");
  if (relative === "") return base;
  return `${base.replace(/\\/g, "/")}/${relative}`;
};

const baseName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

function useNativeFolderPicker(onPick: (path: string) => void, onError: (message: string) => void) {
  return () => {
    const input = document.createElement("input");
    input.type = "file";
    (input as HTMLInputElement & { webkitdirectory?: boolean }).webkitdirectory = true;
    input.multiple = true;
    input.onchange = () => {
      const file = input.files?.[0] as (File & { path?: string }) | undefined;
      const absolute = file?.path;
      if (!file || !absolute) {
        onError("当前环境拿不到绝对路径，请手动填写");
        return;
      }
      const segments = String(file.webkitRelativePath || file.name).split("/");
      let directory = absolute;
      for (let index = 0; index < segments.length; index += 1) {
        const cut = Math.max(directory.lastIndexOf("\\"), directory.lastIndexOf("/"));
        if (cut <= 0) break;
        directory = directory.slice(0, cut);
      }
      onPick(directory);
    };
    input.click();
  };
}

export default function SettingsPage() {
  const { workspace: sessionWorkspace } = useAdmin();
  const [tab, setTab] = useState<Tab>("dirs");
  const [workspace, setWorkspace] = useState(sessionWorkspace);
  const [templatesDir, setTemplatesDir] = useState("dsh-ppt-out/templates");
  const [creationsDir, setCreationsDir] = useState("dsh-ppt-out/creations");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const tabsRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [bar, setBar] = useState({ x: 0, width: 0, ready: false });

  const [picker, setPicker] = useState<{ kind: "templates" | "creations"; data: BrowseResult | null } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastToast = useRef("已保存");

  const showToast = (message: string) => {
    lastToast.current = message;
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };

  useLayoutEffect(() => {
    const element = tabRefs.current[tab];
    if (!element) return;
    setBar((previous) => ({ x: element.offsetLeft, width: element.offsetWidth, ready: previous.ready }));
  }, [tab]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setBar((previous) => ({ ...previous, ready: true })));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const container = tabsRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const element = tabRefs.current[tab];
      if (!element) return;
      setBar((previous) => ({ ...previous, x: element.offsetLeft, width: element.offsetWidth, ready: true }));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [tab]);

  useEffect(() => {
    void (async () => {
      try {
        const result = await loadSettings();
        setTemplatesDir(String(result.config.templatesDir ?? "dsh-ppt-out/templates"));
        setCreationsDir(String(result.config.creationsDir ?? "dsh-ppt-out/creations"));
      } catch (err) {
        setError(err instanceof Error ? err.message : "读取设置失败");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveDirs = async (next: { templatesDir?: string; creationsDir?: string }, message: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await saveSettings({ templatesDir: next.templatesDir ?? templatesDir, creationsDir: next.creationsDir ?? creationsDir }, workspace);
      if (next.templatesDir !== undefined) setTemplatesDir(next.templatesDir);
      if (next.creationsDir !== undefined) setCreationsDir(next.creationsDir);
      if (result.warning) setError(result.warning);
      showToast(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const openPicker = async (kind: "templates" | "creations") => {
    const start = kind === "templates" ? templatesDir : creationsDir;
    setPicker({ kind, data: null });
    let result = await browse(workspace, start).catch(() => null);
    if (!result || !result.ok) result = await browse(workspace, "").catch(() => null);
    setPicker({ kind, data: result });
  };

  const navigate = async (path: string) => {
    if (!picker) return;
    const result = await browse(workspace, path).catch(() => null);
    setPicker({ kind: picker.kind, data: result });
  };

  const confirmPicker = async () => {
    if (!picker?.data) return;
    const current = picker.data.current;
    await saveDirs(
      picker.kind === "templates" ? { templatesDir: current || "." } : { creationsDir: current || "." },
      "保存位置已更新",
    );
    setPicker(null);
  };

  const pickWorkspace = useNativeFolderPicker(
    (path) => {
      setWorkspace(path);
      showToast("保存位置已更新");
    },
    (message) => setError(message),
  );

  const rows: Array<{ kind: DirKind; label: string; relative: string }> = [
    { kind: "templates", label: "模板目录", relative: templatesDir },
    { kind: "creations", label: "创作目录", relative: creationsDir },
    { kind: "workspace", label: "工作区", relative: "" },
  ];

  return (
    <>
      <div className="aip-page-head">
        <div>
          <h1>设置</h1>
        </div>
      </div>

      {error ? <div className="aip-note error">{error}</div> : null}

      <div className="aip-tabs" role="tablist" aria-label="设置分类" ref={tabsRef}>
        <span
          className="aip-tabs-bar"
          data-ready={bar.ready ? "true" : "false"}
          style={{ width: bar.width, transform: `translateX(${bar.x}px)` }}
          aria-hidden="true"
        />
        {TABS.map((item) => (
          <button
            key={item.id}
            ref={(element) => {
              tabRefs.current[item.id] = element;
            }}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`aip-tab${tab === item.id ? " active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "dirs" ? (
        <div className="aip-panel" role="tabpanel">
          <div className="aip-panel-head">
            <div>
              <h3>目录设置</h3>
            </div>
          </div>

          <div className="aip-dir-list">
            {rows.map((row) => {
              const full = row.kind === "workspace" ? workspace : joinPath(workspace, row.relative);
              return (
                <button
                  key={row.kind}
                  type="button"
                  className="aip-dir-row"
                  disabled={busy}
                  onClick={() => {
                    if (row.kind === "workspace") pickWorkspace();
                    else void openPicker(row.kind);
                  }}
                >
                  <span className="aip-folder" aria-hidden="true">
                    {FOLDER_ICON}
                  </span>
                  <span className="aip-path">
                    <b>{row.label}</b>
                    <small>{full}</small>
                  </span>
                  <span className="aip-path-tip">更改路径</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {tab === "about" ? (
        <div className="aip-panel" role="tabpanel">
          <div className="aip-panel-head">
            <div>
              <h3>DSH-PPT</h3>
            </div>
          </div>

          <div className="aip-setting-row">
            <div>
              <div className="s-title">开源地址</div>
              <div className="s-desc">github.com/largeprob/dsh-ppt</div>
            </div>
            <div className="control">
              <a
                className="aip-gh"
                href="https://github.com/largeprob/dsh-ppt"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="在浏览器打开 GitHub 仓库"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                  <path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.2.8-.6v-2.2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.8 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6 4.6-1.5 7.9-5.8 7.9-10.9C23.5 5.7 18.3.5 12 .5Z" />
                </svg>
                <span>GitHub</span>
              </a>
            </div>
          </div>
        </div>
      ) : null}

      <div className={`aip-modal-mask${picker ? " show" : ""}`} aria-hidden={picker ? "false" : "true"}>
        <div className="aip-modal" role="dialog" aria-modal="true" aria-labelledby="aip-dir-title">
          <div className="aip-modal-head">
            <h3 id="aip-dir-title">选择保存位置</h3>
            <button type="button" className="aip-modal-close" aria-label="关闭" onClick={() => setPicker(null)}>
              ×
            </button>
          </div>

          <div className="aip-crumbs">
            <button type="button" className="aip-crumb" onClick={() => void navigate("")}>
              {baseName(workspace)}
            </button>
            {(() => {
              const parts = (picker?.data?.current ?? "").split("/").filter(Boolean);
              return parts.map((segment, index) => {
                const path = parts.slice(0, index + 1).join("/");
                return (
                  <span key={path}>
                    <span className="sp"> › </span>
                    <button
                      type="button"
                      className={`aip-crumb${index === parts.length - 1 ? " current" : ""}`}
                      onClick={() => void navigate(path)}
                    >
                      {segment}
                    </button>
                  </span>
                );
              });
            })()}
          </div>

          <div className="aip-folder-list" role="listbox" aria-label="文件夹列表">
            {(picker?.data?.entries ?? []).map((entry) => (
              <button key={entry.path} type="button" className="aip-folder-item" onClick={() => void navigate(entry.path)}>
                <span className="ico" aria-hidden="true">
                  {FOLDER_ICON}
                </span>
                <span className="name">{entry.name}</span>
                <span className="meta">{entry.count} 个项目</span>
              </button>
            ))}
            {picker && picker.data && picker.data.entries.length === 0 ? (
              <div className="aip-empty">这个文件夹里没有子目录</div>
            ) : null}
          </div>

          <div className="aip-modal-foot">
            <span className="aip-modal-current">{picker?.data ? `/ ${picker.data.current || ""}` : ""}</span>
            <div className="right">
              <button type="button" className="aip-btn aip-btn-ghost" onClick={() => setPicker(null)}>
                取消
              </button>
              <button type="button" className="aip-btn aip-btn-primary" disabled={!picker?.data || busy} onClick={() => void confirmPicker()}>
                选择此文件夹
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className={`aip-toast${toast ? " show" : ""}`} role="status" aria-live="polite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 12.5 9 17l10-10" />
        </svg>
        <span>{toast ?? lastToast.current}</span>
      </div>
    </>
  );
}