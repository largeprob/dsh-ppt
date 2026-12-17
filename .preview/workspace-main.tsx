/**
 * Visual QA harness for the workspace chrome (not shipped). It mounts the real WorkspaceView
 * against a tiny synthetic deck so the header, ribbon, rail, canvas and inspector can be checked
 * at different pane widths. This is a layout preview, not a substitute for the live plugin check.
 */
import { createRoot } from "react-dom/client";

import WorkspaceView from "../admin/workspace/Workspace";

const WORKSPACE = "F:\\CSharp\\Dev\\AIBlog\\go2ppt";
const params = new URLSearchParams(window.location.search);
const dark = params.get("theme") === "dark";
const select = params.get("select");
const ribbon = params.get("ribbon");
const pageParam = Number(params.get("page") ?? "1");

if (dark) {
  const style = document.documentElement.style;
  style.setProperty("--dsw-alias-label-primary", "#ebe8f8");
  style.setProperty("--dsw-alias-label-secondary", "#aaa6c2");
  style.setProperty("--dsw-alias-border-l1", "#3b3854");
  style.setProperty("--dsw-alias-bg-layer-1", "#232132");
  style.setProperty("--dsw-alias-bg-layer-2", "#2c2a3e");
  style.setProperty("--dsw-alias-bg-base", "#181622");
  style.setProperty("--dsw-alias-brand-primary", "#a78bfa");
  style.setProperty("--dsw-alias-state-error-primary", "#ff8c8c");
  style.setProperty("--dsw-alias-state-success-primary", "#6fd3a0");
  style.setProperty("--dsw-alias-state-warn-primary", "#e0b06a");
}

function page(index: number, name: string, title: string, accent: string) {
  return {
    name,
    bg: "#F7F3EC",
    blocks: [
      {
        id: "band",
        frame: { x: 0, y: 0, w: 30, h: 1080 },
        geom: { kind: "preset", prst: "rect" },
        fill: accent,
      },
      {
        id: "kicker",
        frame: { x: 130, y: 130, w: 900, h: 60 },
        content: [{ type: "text", text: `0${index}  /  ${name}`, style: { size: 30, fill: "#76706A", bold: true } }],
      },
      {
        id: "title",
        frame: { x: 130, y: 250, w: 1500, h: 240 },
        content: [{ type: "text", text: title, style: { size: 112, fill: "#252A34", bold: true } }],
      },
      {
        id: "rule",
        frame: { x: 130, y: 540, w: 320, h: 8 },
        geom: { kind: "preset", prst: "rect" },
        fill: accent,
      },
      {
        id: "body",
        frame: { x: 130, y: 610, w: 1180, h: 130 },
        content: [
          {
            type: "text",
            text: "这一页是工作台预览里的示例文本，用来检查画布缩放、缩略图以及属性面板的呈现。",
            style: { size: 38, fill: "#5D5A60" },
          },
        ],
      },
      {
        id: "badge",
        frame: { x: 1570, y: 850, w: 220, h: 120 },
        geom: { kind: "preset", prst: "roundRect", adj: [18000] },
        fill: accent,
        content: [{ type: "text", text: "预览页", style: { size: 40, fill: "#FFFFFF", bold: true, align: "ctr" } }],
      },
      {
        id: "footer",
        frame: { x: 130, y: 960, w: 1100, h: 48 },
        content: [{ type: "text", text: "DSH-PPT workspace preview", style: { size: 24, fill: "#8C8690" } }],
      },
    ],
  };
}

const pages = [
  page(1, "封面", "秋日趣行策划案", "#F06A45"),
  page(2, "目录", "今天聊三件事", "#E7A23F"),
  page(3, "用户", "他们为什么出发", "#5B8C7A"),
  page(4, "洞察", "周末比假期更重要", "#3F7C95"),
  page(5, "方案", "一条更轻的路线", "#7C6BB5"),
  page(6, "数据", "三条线路的实测反馈", "#D06482"),
  {
    name: "图表",
    bg: "#F7F3EC",
    blocks: [
      {
        id: "title",
        frame: { x: 130, y: 170, w: 1400, h: 160 },
        content: [{ type: "text", text: "三条线路的满意度对比", style: { size: 82, fill: "#252A34", bold: true } }],
      },
      {
        id: "chart",
        frame: { x: 150, y: 390, w: 1500, h: 560 },
        content: [
          {
            type: "chart",
            option: {
              xAxis: { type: "category", data: ["亲子", "朋友", "独自"] },
              yAxis: { type: "value" },
              grid: { left: 80, right: 40, top: 30, bottom: 60 },
              series: [
                { name: "满意度", type: "bar", data: [92, 86, 78], itemStyle: { borderRadius: [8, 8, 0, 0] } },
              ],
              textStyle: { fontSize: 28 },
            },
          },
        ],
      },
    ],
  },
];

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
  );
}

window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.includes("/dsh-ppt/api/template/structure")) {
    if (init?.method === "PUT") return json({ ok: true });
    return json({ format: "pptx-deck/2", canvas: { w: 1920, h: 1080 }, pages });
  }
  if (url.includes("/dsh-ppt/api/effects")) return json({});
  return json({ ok: true });
}) as typeof fetch;

const root = document.getElementById("root");
if (!root) throw new Error("no #root");
createRoot(root).render(
  <WorkspaceView
    workspace={WORKSPACE}
    kind="creation"
    template={{
      id: "workspace-preview",
      name: "秋日趣行策划案 · 工作台预览",
      pages: pages.length,
      bytes: 24 * 1024 * 1024,
      updatedAt: "2026-12-15T10:00:00+08:00",
    }}
    onBack={() => undefined}
  />,
);

window.setTimeout(() => {
  if (ribbon) {
    document.querySelector<HTMLButtonElement>(`#rib-tab-${ribbon}`)?.click();
  }
}, 350);

window.setTimeout(() => {
  if (Number.isFinite(pageParam) && pageParam > 1) {
    document.querySelectorAll<HTMLButtonElement>(".rail-list .thumb")[pageParam - 1]?.click();
  }
}, 300);

window.setTimeout(() => {
  if (!select) return;
  const targetId = select === "chart" ? "chart" : "title";
  const target = document.querySelector<HTMLElement>(`.canvas .slide-el[data-block-id="${targetId}"]`);
  if (!target) return;
  const rect = target.getBoundingClientRect();
  target.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + 10,
      clientY: rect.top + 10,
      pointerId: 1,
      button: 0,
    }),
  );
}, 800);

window.setTimeout(() => {
  if (params.get("rail") === "1") document.querySelector<HTMLButtonElement>(".ws-rail-toggle")?.click();
}, 700);

window.setTimeout(() => {
  if (params.get("expand") === "1") document.querySelector<HTMLButtonElement>(".insp-collapse")?.click();
}, 1100);
