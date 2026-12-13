import { useState } from "react";

import { checkUpdate, type UpdateInfo } from "./api";

type Status = "idle" | "checking" | "latest" | "available" | "error";

const LABEL: Record<Status, string> = {
  idle: "检查更新",
  checking: "检查中…",
  latest: "已是最新版",
  available: "有新版本",
  error: "检查失败",
};

/** Top-right control: compares the local version with GitHub's latest release. */
export function UpdateButton() {
  const [status, setStatus] = useState<Status>("idle");
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = async () => {
    if (status === "checking") return;

    if (status === "available" && info?.url) {
      window.open(info.url, "_blank", "noopener,noreferrer");
      return;
    }

    setStatus("checking");
    setMessage(null);
    try {
      const result = await checkUpdate(true);
      setInfo(result);
      if (!result.ok) {
        setStatus("error");
        setMessage(result.message ?? "无法检查更新");
        return;
      }
      if (result.updateAvailable) {
        setStatus("available");
        return;
      }
      setStatus("latest");
      window.setTimeout(() => setStatus((current) => (current === "latest" ? "idle" : current)), 3500);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "无法检查更新");
    }
  };

  const label = status === "available" && info?.latest ? `发现 ${info.latest}` : LABEL[status];
  const title =
    status === "error"
      ? `${message ?? "检查失败"}（点击重试）`
      : status === "available"
        ? `当前 ${info?.current ?? ""}，点击打开 Release 页`
        : status === "latest"
          ? `当前已是最新版 ${info?.current ?? ""}`
          : "检查 GitHub 上的最新版本";

  return (
    <button type="button" className="aip-update" data-state={status} onClick={() => void run()} title={title} disabled={status === "checking"}>
      <svg className={status === "checking" ? "spin" : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 11.5a8 8 0 1 0-2.3 5.7" />
        <path d="M20 4.5v7h-7" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
