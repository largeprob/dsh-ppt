import { useEffect, useMemo, useState } from "react";

import { revealExport } from "../api";

type Props = {
  workspace: string;
  /** Creation name, shown in the subtitle. */
  name: string;
  /** Absolute path of the written .pptx. */
  path: string;
  pages: number;
  warnings: number;
  onClose: () => void;
};

/**
 * "Export succeeded" dialog: file summary plus an action that opens the containing folder.
 *
 * It is rendered through the panel overlay slot (see `OverlayApi`), not from the page: the page lives
 * in the scrolling container, and a dialog anchored there drifts off-screen once the list is scrolled.
 */
export function ExportSuccessModal({ workspace, name, path, pages, warnings, onClose }: Props) {
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  /** File name and the last two folders: a full absolute path never fits, the tail is what matters. */
  const { file, folder } = useMemo(() => {
    const parts = path.split(/[\\/]+/).filter(Boolean);
    const fileName = parts.length > 0 ? parts[parts.length - 1] : path;
    const parents = parts.slice(0, -1);
    const parent = parents.length > 2 ? `…\\${parents.slice(-2).join("\\")}` : parents.join("\\");
    return { file: fileName, folder: parent };
  }, [path]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const openFolder = async () => {
    setRevealError(null);
    setRevealing(true);
    try {
      await revealExport(workspace, path);
    } catch (err) {
      setRevealError(err instanceof Error ? err.message : "打开失败");
    } finally {
      setRevealing(false);
    }
  };

  return (
    <div className="aip-modal-mask show" role="presentation" onClick={onClose}>
      <div
        className="aip-export-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aip-export-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="aip-export-top">
          <span className="aip-export-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.6 10 17.6 19.2 6.8" />
            </svg>
          </span>
          <div className="aip-export-heading">
            <h3 id="aip-export-title">导出成功</h3>
            <p>
              《{name}》 · 共 {pages} 页
            </p>
          </div>
          <button type="button" className="aip-export-x" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="aip-export-file">
          <span className="ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 7.2a2 2 0 0 1 2-2h3.4l2 2.3h7.6a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
            </svg>
          </span>
          <div className="txt">
            <b title={path}>{file}</b>
            <small title={path}>{folder}</small>
          </div>
        </div>

        {warnings > 0 ? (
          <p className="aip-export-warn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 8v5.5M12 17h.01" />
              <path d="M10.3 3.9 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L14.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
            <span>有 {warnings} 条导出提示：渐变/特效可能被简化</span>
          </p>
        ) : null}

        {revealError ? <p className="aip-export-error">{revealError}</p> : null}

        <div className="aip-export-actions">
          <button type="button" className="aip-btn aip-btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="aip-btn aip-btn-primary" disabled={revealing} onClick={() => void openFolder()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6.5a2 2 0 0 1 2-2h3l2 2.2h7a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
              <path d="M9.6 13.4h5.2M12.2 10.8l2.6 2.6-2.6 2.6" />
            </svg>
            {revealing ? "打开中…" : "打开文件"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ExportSuccessModal;
