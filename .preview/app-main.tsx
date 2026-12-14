/**
 * Preview harness (not shipped): mounts the real panel with mocked HTTP so the export dialog can be
 * exercised in a headless browser. Built by `.preview/tsdown.preview.ts`.
 */
import { createRoot } from "react-dom/client";

import { AdminApp } from "../admin/app/plugin";

const CREATION = {
  id: "autumn-outing-foshan-grade6",
  name: "六年级秋游方案 · 佛山禅城 & 三水南丹山",
  templateId: null,
  status: "draft",
  pages: 17,
  updatedAt: "2026-12-14T10:00:00+08:00",
  exportPath: null,
};

const WORKSPACE = "F:\\CSharp\\Dev\\gimage";

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
}

window.fetch = ((input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("/dsh-ppt/api/state")) {
    return json({
      ok: true,
      workspace: WORKSPACE,
      dirs: { root: WORKSPACE, templates: `${WORKSPACE}\\dsh-ppt-out\\templates`, creations: `${WORKSPACE}\\dsh-ppt-out\\creations` },
      cli: "pptx2html.exe",
      templates: [],
      creations: [CREATION, { ...CREATION, id: "second", name: "第二份创作" }],
    });
  }
  if (url.includes("/dsh-ppt/api/export")) {
    return json({
      ok: true,
      path: `${WORKSPACE}\\dsh-ppt-out\\creations\\autumn-outing-foshan-grade6\\autumn-outing-foshan-grade6.pptx`,
      pages: 17,
      warnings: ["渐变占位"],
    });
  }
  if (url.includes("/dsh-ppt/api/reveal")) {
    return json({ ok: true, path: "" });
  }
  if (url.includes("/dsh-ppt/api/update")) {
    return json({ ok: true, current: "0.2.5" });
  }
  return json({ ok: true });
}) as typeof fetch;

const host = document.getElementById("root");
if (!host) throw new Error("no #root");
createRoot(host).render(<AdminApp workspace={WORKSPACE} />);

// Drive the UI: open the card menu of the first creation, then click "导出 PPTX".
window.setTimeout(() => {
  const kebab = document.querySelector<HTMLButtonElement>(".aip-card .kebab");
  kebab?.click();
  window.setTimeout(() => {
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>(".aip-menu button"));
    const exportItem = items.find((item) => item.textContent?.includes("导出"));
    exportItem?.click();
  }, 60);
}, 250);

// Then exercise the dialog: "打开文件" must not error, "关闭" must remove it from the overlay slot.
const results: string[] = [];
const check = (label: string, ok: boolean) => {
  results.push(`${label}=${ok ? "ok" : "FAIL"}`);
  document.body.dataset.checks = results.join("; ");
};

window.setTimeout(() => {
  check("dialog open", Boolean(document.querySelector(".aip-export-dialog")));
  const primary = document.querySelector<HTMLButtonElement>(".aip-export-actions .aip-btn-primary");
  primary?.click();
}, 900);

window.setTimeout(() => {
  check("no reveal error", !document.querySelector(".aip-export-error"));
  const close = Array.from(document.querySelectorAll<HTMLButtonElement>(".aip-export-actions .aip-btn")).find((b) =>
    b.textContent?.includes("关闭"),
  );
  close?.click();
}, 1300);

window.setTimeout(() => {
  check("dialog closed", !document.querySelector(".aip-export-dialog"));
  check("mask removed", !document.querySelector(".aip-modal-mask"));
}, 1700);
