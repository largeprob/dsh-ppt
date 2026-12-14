#!/usr/bin/env node
/**
 * Generates the 排版 reference library as standalone 1920×1080 HTML skeletons.
 *
 * Output: resources/skills/dsh-ppt/tels/排版/html/
 *   01…15 (+09 A/B): HTML skeletons converted from the 16 reference images
 *   16…65: 50 new layouts (covers, agenda, grids, hero images, framed cards,
 *          surroundings, timelines, models, data and comparison pages)
 *   index.html: gallery of every skeleton
 *
 * Box shorthand: [x, y, w, h, kind, shape, slot, rotateDeg] in **pixels** of the
 * 1920×1080 stage (decorative shapes may overflow the stage; it is clipped).
 * kind: v visual / a accent / t text / g light card / w white card / o outline /
 * l line / d dots / glass / c1…c5 ramp.
 * shape: r rect / p pill / c circle / f frame / x cut-corner / dg diagonal /
 * h hexagon / tri triangle / trap trapezoid / arw arrow / blob / semi / semiL / wave.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, "..", "resources", "skills", "dsh-ppt", "tels", "排版");

const sanitize = (s) => s.replace(/[\\/:*?"<>|]/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");

const BOX = (a) => ({
  x: a[0], y: a[1], w: a[2], h: a[3],
  kind: a[4] ?? "t", shape: a[5] ?? "r", slot: a[6] ?? "", rot: a[7] ?? 0,
});

function cols(n, o = {}) {
  const { x = 70, y = 160, w = 1780, h = 800, gap = 30, kind = "v", slot = "内容" } = o;
  const unit = (w - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => [x + i * (unit + gap), y, unit, h, kind, "r", `${slot}${i + 1}`]);
}
function rowsOf(n, o = {}) {
  const { x = 70, y = 160, w = 1780, h = 800, gap = 30, kind = "v", slot = "内容" } = o;
  const unit = (h - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => [x, y + i * (unit + gap), w, unit, kind, "r", `${slot}${i + 1}`]);
}
const bars = (n, o = {}) => {
  const { x = 70, y = 200, w = 1780, h = 80, gap = 20, kind = "t", slot = "要点" } = o;
  return rowsOf(n, { x, y, w, h: h * n + gap * (n - 1), gap, kind, slot });
};
const L = (no, title, cat, note, boxes, extras = []) => ({ no, title, cat, note, boxes: boxes.map(BOX), extras });

const LAYOUTS = [
  /* ---- 01–15 + 09B: converted from the 16 reference images ---- */
  L("01", "平铺排版", "并列结构", "四等宽竖栏，适合 4 个并列要点或四张图。", cols(4, { y: 140, h: 800 })),
  L("02", "模块排版", "模块化", "上排「2 小 + 1 大」、下排两条横带，适合模块化图文混排。", [
    [70, 140, 430, 320, "v"], [530, 140, 430, 320, "v"], [990, 140, 860, 320, "v"],
    [70, 490, 860, 420, "t"], [990, 490, 860, 420, "t"],
  ]),
  L("03", "错落排版", "节奏", "四块高低错落，适合有节奏感的并列内容。", [
    [70, 260, 380, 560, "v"], [490, 140, 380, 680, "v"], [910, 300, 380, 520, "v"], [1330, 180, 520, 640, "v"],
  ]),
  L("04", "三维排版", "层次", "四块阶梯起伏，适合递进、对比或时间顺序。", [
    [70, 420, 380, 520, "v"], [490, 180, 380, 760, "v"], [910, 520, 380, 420, "v"], [1330, 260, 520, 680, "v"],
  ]),
  L("05", "中心环绕对称", "关系", "中心圆 + 左右各四条文字带，适合核心概念 + 双向说明。", [
    [780, 380, 360, 360, "v", "c", "核心"],
    ...bars(4, { x: 70, y: 180, w: 540 }), ...bars(4, { x: 1310, y: 180, w: 540 }),
  ]),
  L("06", "两个中心环绕", "关系", "双中心圆 + 两侧文字带，适合双主题对比。", [
    [520, 420, 300, 300, "v", "c", "主题 A"], [1100, 420, 300, 300, "v", "c", "主题 B"],
    ...bars(4, { x: 70, y: 200, w: 380 }), ...bars(4, { x: 1470, y: 200, w: 380 }),
  ]),
  L("07", "对角线对称环绕", "关系", "中心圆 + 沿对角线分布的小圆，适合关系网络。", [
    [780, 360, 360, 360, "v", "c", "核心"],
    [420, 260, 110, 110, "a", "c"], [1330, 260, 110, 110, "a", "c"],
    [380, 640, 110, 110, "a", "c"], [1290, 640, 110, 110, "a", "c"],
    [600, 180, 90, 90, "t", "c"], [1180, 800, 90, 90, "t", "c"],
  ]),
  L("08", "散点式环绕", "关系", "中心圆 + 大小不一的散点圆，适合发散型要点。", [
    [760, 340, 400, 400, "v", "c", "核心"],
    [360, 200, 150, 150, "t", "c"], [1420, 260, 120, 120, "t", "c"],
    [300, 620, 190, 190, "t", "c"], [1360, 640, 160, 160, "t", "c"],
    [620, 140, 70, 70, "a", "c"], [1240, 150, 50, 50, "a", "c"],
    [600, 840, 90, 90, "a", "c"], [1250, 850, 60, 60, "a", "c"],
  ]),
  L("09", "半环绕式A", "关系", "底部半圆 + 上方环绕文字带，适合「主题 + 环绕要点」。", [
    [660, 540, 600, 540, "v", "semi", "主视觉"],
    [760, 170, 400, 80, "t"], [600, 270, 320, 80, "t"], [1000, 270, 320, 80, "t"],
    [400, 380, 300, 80, "t"], [1220, 380, 300, 80, "t"],
  ]),
  L("09", "半环绕式B", "关系", "左侧半圆 + 右侧环绕文字带，半环绕式的横版变体。", [
    [70, 300, 620, 620, "v", "semiL", "主视觉"],
    [760, 220, 900, 100, "t"], [760, 360, 760, 100, "t"], [760, 500, 820, 100, "t"],
    [760, 640, 700, 100, "t"], [760, 780, 860, 100, "t"],
  ]),
  L("10", "横向分栏", "分栏", "左右 5:5 分栏，适合对比或双栏图文。", [
    [0, 0, 1000, 1080, "v"], [1000, 0, 920, 1080, "w", "r", "正文区"],
  ]),
  L("11", "纵向分栏", "分栏", "上下分栏，下部主色带，适合标题 + 内容。", [
    [0, 0, 1920, 760, "w", "r", "正文区"], [0, 760, 1920, 320, "v", "r", "主题色带"],
  ]),
  L("12", "栏腰分栏", "分栏", "横向色带 + 穿过色带的四栏内容。", [
    [0, 180, 1920, 220, "v", "r", "腰封"],
    [180, 300, 300, 560, "t"], [520, 300, 300, 560, "t"], [860, 300, 300, 560, "t"], [1200, 300, 300, 560, "t"],
  ]),
  L("13", "等分分栏", "分栏", "五等分竖向色阶，适合流程、并列层级。", [
    [0, 0, 384, 1080, "c1"], [384, 0, 384, 1080, "c2"], [768, 0, 384, 1080, "c3"],
    [1152, 0, 384, 1080, "c4"], [1536, 0, 384, 1080, "c5"],
  ]),
  L("14", "异形分栏", "异形", "左侧白区 + 右侧曲线异形色块，适合不对称图文。", [
    [0, 0, 1040, 1080, "w", "r", "正文区"], [880, -160, 1400, 1400, "v", "c", "主视觉"],
  ]),
  L("15", "沿线布局", "流程", "一排小方块 + 底部色带，适合流程、阶段页。", [
    ...cols(5, { x: 240, y: 240, w: 1440, h: 240, gap: 60, kind: "t", slot: "阶段" }),
    [0, 760, 1920, 320, "v", "r", "主题色带"],
  ]),

  /* ---- 16–22 covers / agenda / section pages ---- */
  L("16", "封面居中大标题", "封面页", "极简封面：居中大标题 + 副标题 + 页脚，适合主题陈述。", [
    [70, 60, 140, 36, "a", "p", "logo"],
    [260, 340, 1400, 230, "t", "r", "主标题"],
    [560, 610, 800, 70, "t", "p", "副标题"],
    [70, 950, 1780, 2, "l"], [70, 980, 560, 30, "o", "p", "汇报人 / 日期"],
  ], ["corners"]),
  L("17", "封面左文右图", "封面页", "左侧文字信息、右侧主视觉大图，适合品牌/产品发布。", [
    [70, 220, 760, 190, "t", "r", "主标题"], [70, 440, 640, 90, "t", "r", "副标题"],
    [70, 560, 560, 150, "o", "f", "摘要"], [70, 900, 360, 40, "o", "p", "日期"],
    [900, 120, 950, 840, "v", "r", "主视觉图"], [880, 100, 990, 880, "f", "f"],
  ]),
  L("18", "封面全屏图", "封面页", "整页大图 + 左下标题条，适合视觉冲击型开场。", [
    [0, 0, 1920, 1080, "v", "r", "全屏图"], [120, 720, 1200, 180, "t", "r", "标题"],
    [120, 920, 700, 46, "t", "p", "副标题"], [60, 60, 1800, 960, "f", "f"],
  ]),
  L("19", "目录三栏卡片", "目录页", "三张卡片 + 编号，适合 3 个章节的结构。", [
    [70, 110, 700, 90, "t", "r", "目录"],
    ...cols(3, { x: 70, y: 260, w: 1780, h: 620, gap: 40, kind: "g", slot: "章节" }),
    [120, 300, 90, 90, "a", "c", "01"], [730, 300, 90, 90, "a", "c", "02"], [1340, 300, 90, 90, "a", "c", "03"],
  ]),
  L("20", "目录双栏索引", "目录页", "左侧色块 + 右侧四行索引，适合 4 个章节。", [
    [0, 0, 700, 1080, "v", "r", "目录"], [90, 430, 520, 90, "t", "r", "目录"],
    ...bars(4, { x: 820, y: 240, w: 1000, kind: "g" }),
    [820, 240, 70, 70, "a", "c", "01"], [820, 430, 70, 70, "a", "c", "02"],
    [820, 620, 70, 70, "a", "c", "03"], [820, 810, 70, 70, "a", "c", "04"],
  ]),
  L("21", "章节过渡大号数字", "过渡页", "超大章节号 + 标题，适合章节切换。", [
    [120, 260, 620, 400, "t", "r", "01"], [820, 380, 900, 130, "t", "r", "章节标题"],
    [820, 530, 780, 60, "o", "p", "引导语"], [120, 700, 500, 3, "l"],
  ]),
  L("22", "章节过渡竖排侧标", "过渡页", "左侧竖排色带 + 右侧大标题，适合杂志风过渡页。", [
    [70, 90, 150, 900, "v", "r", "侧标"], [340, 300, 900, 150, "t", "r", "章节标题"],
    [340, 480, 700, 60, "o", "p", "副标题"], [340, 800, 1200, 2, "l"],
    [1500, 80, 350, 900, "g", "x", "装饰块"],
  ], ["corners"]),

  /* ---- 23–30 grids / magazine / image + text ---- */
  L("23", "黄金分割5-3", "图文", "左侧 5 份大图、右侧 3 份文字，经典黄金分割。", [
    [70, 120, 1080, 840, "v", "r", "主视觉"], [1200, 150, 650, 110, "t", "r", "标题"],
    ...bars(4, { x: 1200, y: 320, w: 650, kind: "g" }), [1200, 780, 300, 160, "o", "f", "数据/图表"],
  ]),
  L("24", "三栏图文", "图文", "三栏「上图下文」，适合三个并列案例。", [
    ...cols(3, { x: 70, y: 140, w: 1780, h: 380, gap: 40, kind: "v", slot: "配图" }),
    ...cols(3, { x: 70, y: 550, w: 1780, h: 380, gap: 40, kind: "g", slot: "说明" }),
  ]),
  L("25", "品字三块", "模块化", "上两下一，适合「两项并列 + 一项总结」。", [
    [70, 140, 860, 380, "v", "r", "内容1"], [990, 140, 860, 380, "v", "r", "内容2"],
    [70, 550, 1780, 380, "t", "r", "总结"],
  ]),
  L("26", "四宫格", "网格", "2×2 卡片，适合四个并列模块。", [
    ...cols(2, { x: 70, y: 140, w: 1780, h: 380, gap: 40, kind: "g", slot: "模块" }),
    ...cols(2, { x: 70, y: 550, w: 1780, h: 380, gap: 40, kind: "g", slot: "模块" }),
  ], ["grid-bg"]),
  L("27", "六宫格", "网格", "2×3 卡片，适合六个要点或产品特性。", [
    ...cols(3, { x: 70, y: 140, w: 1780, h: 380, gap: 40, kind: "g", slot: "要点" }),
    ...cols(3, { x: 70, y: 550, w: 1780, h: 380, gap: 40, kind: "g", slot: "要点" }),
  ]),
  L("28", "九宫格", "网格", "3×3 小卡片，适合九宫格图文、九项功能。", [
    ...cols(3, { x: 70, y: 120, w: 1780, h: 270, gap: 30, kind: "g", slot: "卡片" }),
    ...cols(3, { x: 70, y: 410, w: 1780, h: 270, gap: 30, kind: "g", slot: "卡片" }),
    ...cols(3, { x: 70, y: 700, w: 1780, h: 270, gap: 30, kind: "g", slot: "卡片" }),
  ]),
  L("29", "杂志左图右文", "图文", "左侧出血大图 + 右侧标题、正文、引文，杂志感。", [
    [0, 0, 1000, 1080, "v", "r", "主视觉"], [1060, 130, 780, 160, "t", "r", "标题"],
    [1060, 340, 700, 240, "g", "r", "正文"], [1060, 620, 640, 200, "o", "f", "引文"],
    [1060, 880, 500, 40, "o", "p", "作者"],
  ]),
  L("30", "上图下文", "图文", "上方大图 + 下方三栏文字，适合主题页。", [
    [0, 0, 1920, 620, "v", "r", "主视觉"], [70, 660, 900, 100, "t", "r", "标题"],
    ...cols(3, { x: 70, y: 800, w: 1780, h: 200, gap: 40, kind: "g", slot: "说明" }),
  ]),

  /* ---- 31–37 hero / curved splits / circle focal ---- */
  L("31", "全屏图+底部标题条", "大图", "整页图 + 底部半透明标题条，适合章节封面。", [
    [0, 0, 1920, 1080, "v", "r", "全屏图"], [0, 760, 1920, 200, "g", "r", "标题条"],
    [90, 800, 900, 120, "t", "r", "标题"], [1200, 830, 620, 60, "o", "p", "副标题"],
  ]),
  L("32", "半屏图+要点", "图文", "右半屏图、左侧标题与四条要点。", [
    [960, 0, 960, 1080, "v", "r", "主视觉"], [80, 160, 760, 140, "t", "r", "标题"],
    ...bars(4, { x: 80, y: 400, w: 760, kind: "g", h: 90, gap: 40, slot: "要点" }),
  ]),
  L("33", "出血图+圆角叠卡", "大图", "全屏图 + 右下圆角卡片，适合金句或结论。", [
    [0, 0, 1920, 1080, "v", "r", "全屏图"], [1080, 480, 760, 480, "g", "r", "结论卡"],
    [1140, 540, 640, 80, "t", "r", "结论标题"], [1140, 660, 620, 120, "o", "f", "补充说明"],
  ]),
  L("34", "曲线分割左右", "异形", "S 形曲线把页面分成左右两个内容区。", [
    [0, 0, 1000, 1080, "g", "r", "左侧内容"], [1050, 0, 870, 1080, "v", "r", "右侧内容"],
    [880, 0, 240, 1080, "a", "blob", "曲线过渡"],
  ]),
  L("35", "波浪分割上下", "异形", "上方大图，下方用波浪线切出文字区。", [
    [0, 0, 1920, 620, "v", "r", "主视觉"], [0, 700, 1920, 380, "g", "r", "文字区"],
    [0, 600, 1920, 140, "a", "wave", "波浪分割"], [90, 780, 900, 100, "t", "r", "标题"],
    [1100, 790, 700, 160, "g", "r", "正文"],
  ]),
  L("36", "斜切分栏", "异形", "对角线斜切，左右两个内容区，动感强。", [
    [0, 0, 1920, 1080, "g", "r", "底色区"], [0, 0, 1180, 1080, "v", "dg", "主视觉"],
    [1260, 200, 580, 200, "t", "r", "标题"], [1260, 460, 520, 380, "o", "f", "正文"],
  ]),
  L("37", "圆形主视觉", "大图", "中心圆形主视觉 + 四角说明卡，适合核心概念页。", [
    [660, 300, 600, 600, "v", "c", "主视觉"],
    [70, 110, 460, 220, "g", "r", "说明1"], [1390, 110, 460, 220, "g", "r", "说明2"],
    [70, 750, 460, 220, "g", "r", "说明3"], [1390, 750, 460, 220, "g", "r", "说明4"],
  ], ["corners"]),

  /* ---- 38–45 framed / decorated cards ---- */
  L("38", "多边形遮罩", "异形", "六边形图片 + 右侧文字，适合产品/人物特写。", [
    [120, 240, 700, 620, "v", "h", "六边形图"], [940, 260, 820, 130, "t", "r", "标题"],
    [940, 440, 760, 300, "g", "r", "正文"], [940, 800, 620, 60, "o", "p", "标签"],
  ]),
  L("39", "描边卡片网格", "异形", "空心描边卡片 2×2，轻量、留白多。", [
    ...cols(2, { x: 70, y: 140, w: 1780, h: 380, gap: 40, kind: "o", slot: "卡片" }),
    ...cols(2, { x: 70, y: 550, w: 1780, h: 380, gap: 40, kind: "o", slot: "卡片" }),
    [120, 180, 90, 90, "a", "c", "01"], [710, 180, 90, 90, "a", "c", "02"],
    [120, 590, 90, 90, "a", "c", "03"], [710, 590, 90, 90, "a", "c", "04"],
  ]),
  L("40", "角标装饰卡", "异形", "三张卡片各带 L 形角标，细节更精致。", [
    ...cols(3, { x: 70, y: 180, w: 1780, h: 700, gap: 40, kind: "g", slot: "卡片" }),
    [100, 140, 120, 6, "v"], [100, 140, 6, 120, "v"], [510, 140, 120, 6, "v"],
    [510, 140, 6, 120, "v"], [920, 140, 120, 6, "v"], [920, 140, 6, 120, "v"],
  ]),
  L("41", "双线边框海报", "异形", "双线边框 + 居中内容，仪式感强。", [
    [60, 60, 1800, 960, "f", "f"], [120, 120, 1680, 840, "f", "f"],
    [380, 330, 1160, 170, "t", "r", "主标题"], [560, 540, 800, 70, "t", "p", "副标题"],
    [560, 760, 800, 3, "l"], [560, 800, 800, 40, "o", "p", "页脚"],
  ]),
  L("42", "底纹+内容层", "装饰", "点阵底纹上叠内容卡片，安静有质感。", [
    [0, 0, 1920, 1080, "d"], [140, 200, 1640, 680, "w", "r", "内容卡"],
    [240, 280, 800, 120, "t", "r", "标题"], [240, 460, 700, 300, "g", "r", "正文"],
    [1040, 300, 560, 460, "o", "f", "图表"],
  ]),
  L("43", "毛玻璃叠图卡", "装饰", "大图上叠半透明玻璃卡，现代科技风。", [
    [0, 0, 1920, 1080, "v", "r", "全屏图"], [1100, 240, 700, 600, "glass", "r", "毛玻璃卡"],
    [1160, 300, 560, 110, "t", "r", "标题"], [1160, 450, 500, 220, "g", "r", "正文"],
    [1160, 700, 300, 60, "o", "p", "标签"],
  ]),
  L("44", "便签墙", "装饰", "六张微旋转的便签，适合头脑风暴、痛点墙。", [
    [150, 160, 460, 340, "w", "r", "便签1", -3], [660, 140, 460, 340, "w", "r", "便签2", 2],
    [1170, 170, 460, 340, "w", "r", "便签3", -1.5], [220, 580, 460, 340, "w", "r", "便签4", 1.5],
    [730, 600, 460, 340, "w", "r", "便签5", -2], [1240, 590, 460, 340, "w", "r", "便签6", 3],
  ]),
  L("45", "悬浮卡片组", "装饰", "三张卡片错位叠放，主次分明。", [
    [140, 240, 760, 620, "g", "r", "卡片1"], [620, 200, 760, 620, "o", "f", "卡片2"],
    [1080, 300, 700, 560, "v", "r", "卡片3"],
  ]),

  /* ---- 46–50 relation diagrams ---- */
  L("46", "放射状关系", "关系", "中心节点 + 六条放射线 + 外围标签。", [
    [760, 390, 400, 300, "v", "p", "中心"],
    [330, 190, 320, 90, "g", "r", "分支1"], [330, 500, 320, 90, "g", "r", "分支2"],
    [330, 810, 320, 90, "g", "r", "分支3"], [1270, 190, 320, 90, "g", "r", "分支4"],
    [1270, 500, 320, 90, "g", "r", "分支5"], [1270, 810, 320, 90, "g", "r", "分支6"],
    [650, 260, 620, 3, "l"], [650, 818, 620, 3, "l"],
  ]),
  L("47", "同心圆", "关系", "三层同心环 + 右侧说明，适合圈层、辐射模型。", [
    [120, 140, 800, 800, "c1", "c", "外圈"], [240, 260, 560, 560, "c2", "c", "中圈"],
    [360, 380, 320, 320, "v", "c", "核心"], [1050, 200, 760, 130, "t", "r", "标题"],
    ...bars(4, { x: 1050, y: 390, w: 760, kind: "g", h: 100, gap: 40, slot: "层级" }),
  ]),
  L("48", "弧形阵列", "关系", "沿弧线分布节点，适合发展阶段。", [
    [180, 640, 260, 260, "v", "c", "节点1"], [520, 420, 260, 260, "a", "c", "节点2"],
    [900, 300, 260, 260, "t", "c", "节点3"], [1290, 420, 260, 260, "t", "c", "节点4"],
    [1640, 640, 200, 200, "t", "c", "节点5"], [70, 80, 900, 110, "t", "r", "标题"],
  ]),
  L("49", "双圆并置", "关系", "两个大圆 + 两列说明，适合双主题对比。", [
    [200, 220, 560, 560, "v", "c", "主题 A"], [760, 220, 560, 560, "a", "c", "主题 B"],
    [1400, 240, 380, 120, "g", "r", "A 说明"], [1400, 640, 380, 120, "g", "r", "B 说明"],
    [140, 830, 700, 80, "o", "p", "结论"],
  ]),
  L("50", "中心+卫星卡", "关系", "中心卡 + 四张卫星卡，适合平台/生态结构。", [
    [760, 400, 400, 280, "v", "r", "中心"],
    [150, 150, 440, 240, "g", "r", "卫星1"], [1330, 150, 440, 240, "g", "r", "卫星2"],
    [150, 690, 440, 240, "g", "r", "卫星3"], [1330, 690, 440, 240, "g", "r", "卫星4"],
    [330, 402, 380, 3, "l"], [1210, 402, 380, 3, "l"], [950, 260, 3, 120, "l"], [950, 700, 3, 120, "l"],
  ]),

  /* ---- 51–56 timelines / flows ---- */
  L("51", "横向时间轴", "时间线", "横向轴线 + 五个节点，上下交替排布。", [
    [100, 530, 1720, 6, "v"],
    [220, 400, 240, 70, "t", "r", "时间点1"], [520, 620, 240, 70, "t", "r", "时间点2"],
    [820, 400, 240, 70, "t", "r", "时间点3"], [1120, 620, 240, 70, "t", "r", "时间点4"],
    [1420, 400, 240, 70, "t", "r", "时间点5"],
    [320, 500, 40, 40, "v", "c"], [620, 520, 40, 40, "v", "c"], [920, 500, 40, 40, "v", "c"],
    [1220, 520, 40, 40, "v", "c"], [1520, 500, 40, 40, "v", "c"],
  ]),
  L("52", "纵向时间轴", "时间线", "竖向轴线 + 四行节点，适合详细进程。", [
    [260, 120, 6, 860, "v"],
    [340, 140, 700, 120, "t", "r", "阶段1"], [340, 350, 700, 120, "t", "r", "阶段2"],
    [340, 560, 700, 120, "t", "r", "阶段3"], [340, 770, 700, 120, "t", "r", "阶段4"],
    [196, 150, 60, 60, "v", "c", "01"], [196, 360, 60, 60, "v", "c", "02"],
    [196, 570, 60, 60, "v", "c", "03"], [196, 780, 60, 60, "v", "c", "04"],
    [1150, 200, 620, 500, "g", "r", "说明图"],
  ]),
  L("53", "S形时间线", "时间线", "S 形路径串联五个节点，节奏灵活。", [
    [180, 200, 300, 200, "v", "c", "01"], [560, 420, 300, 200, "t", "c", "02"],
    [940, 200, 300, 200, "t", "c", "03"], [1320, 420, 300, 200, "t", "c", "04"],
    [1660, 200, 180, 180, "t", "c", "05"],
    [320, 320, 320, 3, "l"], [760, 470, 240, 3, "l"], [1140, 320, 300, 3, "l"], [1520, 470, 220, 3, "l"],
  ]),
  L("54", "步骤箭头", "流程", "四个箭头首尾相接，适合流程步骤。", [
    [90, 380, 390, 260, "v", "arw", "步骤1"], [500, 380, 390, 260, "a", "arw", "步骤2"],
    [910, 380, 390, 260, "t", "arw", "步骤3"], [1320, 380, 390, 260, "t", "arw", "步骤4"],
    [90, 720, 1620, 60, "o", "p", "说明"],
  ]),
  L("55", "循环流程", "流程", "四个节点围成环形，适合闭环流程。", [
    [120, 140, 260, 260, "v", "c", "01"], [1540, 140, 260, 260, "v", "c", "02"],
    [1540, 680, 260, 260, "v", "c", "03"], [120, 680, 260, 260, "v", "c", "04"],
    [700, 470, 520, 160, "g", "p", "中心说明"], [620, 260, 700, 3, "l"], [620, 818, 700, 3, "l"],
  ]),
  L("56", "漏斗", "流程", "三层漏斗逐级收窄，适合筛选、转化。", [
    [360, 180, 1200, 220, "v", "trap", "层级1"], [480, 430, 960, 220, "a", "trap", "层级2"],
    [620, 680, 680, 220, "t", "trap", "层级3"], [380, 940, 200, 50, "o", "p", "结论"],
  ]),

  /* ---- 57–61 structure models ---- */
  L("57", "金字塔", "模型", "三层金字塔 + 右侧说明，适合层级/理念。", [
    [560, 120, 400, 220, "v", "tri", "顶层"], [420, 380, 680, 240, "a", "trap", "中层"],
    [280, 660, 960, 260, "t", "trap", "底层"],
    [1340, 260, 460, 120, "g", "r", "说明1"], [1340, 420, 460, 120, "g", "r", "说明2"],
    [1340, 580, 460, 120, "g", "r", "说明3"],
  ]),
  L("58", "四象限", "模型", "坐标轴 + 四个象限，适合定位、策略选择。", [
    [220, 519, 1480, 3, "o"], [940, 150, 3, 780, "o"],
    [260, 180, 620, 320, "t", "r", "象限1"], [1000, 180, 620, 320, "t", "r", "象限2"],
    [260, 540, 620, 320, "t", "r", "象限3"], [1000, 540, 620, 320, "t", "r", "象限4"],
    [980, 40, 160, 46, "o", "p", "纵轴"], [1740, 480, 140, 46, "o", "p", "横轴"],
  ]),
  L("59", "SWOT", "模型", "2×2 彩色四格，经典 SWOT。", [
    [120, 140, 800, 380, "v", "r", "S 优势"], [980, 140, 800, 380, "a", "r", "W 劣势"],
    [120, 560, 800, 380, "t", "r", "O 机会"], [980, 560, 800, 380, "g", "r", "T 威胁"],
  ]),
  L("60", "鱼骨图", "模型", "主脊 + 四根鱼骨，适合归因分析。", [
    [120, 520, 1500, 6, "v"], [200, 300, 6, 220, "o"], [200, 520, 6, 220, "o"],
    [700, 280, 6, 240, "o"], [700, 520, 6, 240, "o"], [1200, 300, 6, 220, "o"], [1200, 520, 6, 220, "o"],
    [1560, 440, 240, 180, "v", "r", "结果"],
    [120, 180, 420, 80, "t", "r", "原因1"], [620, 160, 420, 80, "t", "r", "原因2"],
    [1120, 180, 420, 80, "t", "r", "原因3"], [1120, 800, 420, 80, "t", "r", "原因4"],
  ]),
  L("61", "组织架构树", "模型", "根节点 + 三个分支 + 两个子节点。", [
    [760, 100, 400, 150, "v", "r", "总部"],
    [300, 380, 360, 140, "g", "r", "分支1"], [780, 380, 360, 140, "g", "r", "分支2"],
    [1260, 380, 360, 140, "g", "r", "分支3"],
    [380, 700, 300, 120, "g", "r", "子部门"], [1180, 700, 340, 120, "g", "r", "子部门"],
    [950, 250, 3, 130, "l"], [480, 330, 3, 50, "l"], [950, 330, 3, 50, "l"],
    [1420, 330, 3, 50, "l"], [480, 520, 3, 180, "l"], [1420, 520, 3, 180, "l"],
  ]),

  /* ---- 62–65 data / comparison ---- */
  L("62", "大数字卡", "数据", "三张大数字卡 + 说明，适合关键指标。", [
    ...cols(3, { x: 70, y: 200, w: 1780, h: 440, gap: 40, kind: "g", slot: "指标" }),
    [160, 280, 420, 160, "t", "r", "92%"], [700, 280, 420, 160, "t", "r", "3.5×"],
    [1240, 280, 420, 160, "t", "r", "TOP 1"], [160, 740, 1600, 80, "o", "p", "口径说明"],
  ]),
  L("63", "仪表盘+图表", "数据", "左侧仪表 + 右侧图表 + 三个 KPI。", [
    [120, 240, 520, 520, "a", "semi", "仪表"], [120, 820, 520, 60, "o", "p", "指标名"],
    [760, 200, 1000, 520, "g", "r", "图表区"],
    ...cols(3, { x: 760, y: 780, w: 1000, h: 160, gap: 30, kind: "t", slot: "KPI" }),
  ]),
  L("64", "对比VS", "对比", "左右两块 + 中间 VS 圆标。", [
    [60, 120, 780, 860, "g", "r", "方案 A"], [1080, 120, 780, 860, "t", "r", "方案 B"],
    [850, 460, 220, 220, "v", "c", "VS"],
    [120, 200, 500, 90, "t", "r", "A 标题"], [1200, 200, 500, 90, "o", "r", "B 标题"],
  ]),
  L("65", "前后对比", "对比", "左「之前」、右「之后」，中间箭头过渡。", [
    [60, 200, 760, 680, "g", "r", "之前"], [1100, 200, 760, 680, "v", "r", "之后"],
    [880, 480, 200, 120, "a", "arw", "→"],
    [140, 160, 420, 60, "o", "p", "Before"], [1180, 160, 420, 60, "t", "p", "After"],
  ]),
];

const CSS = `
:root{--ink:#1E3A8A;--blue:#2563EB;--mid:#6E9CF3;--pale:#B7D0FB;--line:#DCE6FA;
--c1:#E8F0FE;--c2:#C9DCFC;--c3:#A9C6F9;--c4:#7FA7F5;--c5:#2F66E8}
*{box-sizing:border-box}
html,body{margin:0;background:#F3F6FC;color:#0F172A;font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif}
header{display:flex;align-items:baseline;gap:16px;padding:18px 28px 12px}
header .no{font:800 28px/1 ui-monospace,monospace;color:var(--blue)}
header h1{font-size:20px;margin:0}
header .cat{color:#64748B;font-size:13px}
header .note{margin-left:auto;color:#475569;font-size:13px;max-width:640px;text-align:right;line-height:1.5}
.legend{padding:0 28px 10px;color:#94A3B8;font-size:12px}.legend b{color:var(--blue)}
.stage-wrap{position:relative;margin:0 auto}
.stage{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;background:#fff;overflow:hidden;box-shadow:0 18px 50px rgba(30,58,138,.16)}
.stage>div{position:absolute}
.slot{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:600;letter-spacing:.06em;padding:8px;text-align:center;line-height:1.3;pointer-events:none}
.k-v{background:var(--blue)}.k-v>.slot{color:rgba(255,255,255,.9)}
.k-a{background:var(--mid)}.k-a>.slot{color:rgba(255,255,255,.92)}
.k-t{background:var(--pale)}.k-t>.slot{color:var(--ink)}
.k-g{background:#EFF4FE;border:1px solid var(--line);box-shadow:0 10px 24px rgba(30,58,138,.06)}.k-g>.slot{color:#36507E}
.k-w{background:#fff;border:1px solid var(--line);box-shadow:0 10px 24px rgba(30,58,138,.08)}.k-w>.slot{color:#36507E}
.k-o{background:transparent;border:4px solid rgba(37,99,235,.55)}.k-o>.slot{color:var(--blue)}
.k-l{background:var(--blue)}
.k-d{background-image:radial-gradient(#A9C0EE 2.4px,transparent 2.4px);background-size:26px 26px;background-color:#FAFBFF}
.k-glass{background:rgba(255,255,255,.32);border:1px solid rgba(255,255,255,.75);backdrop-filter:blur(18px) saturate(140%);box-shadow:0 16px 48px rgba(15,23,42,.18)}
.k-glass>.slot{color:#fff}
.k-c1{background:var(--c1)}.k-c1>.slot{color:#36507E}
.k-c2{background:var(--c2)}.k-c2>.slot{color:#2E4D82}
.k-c3{background:var(--c3)}.k-c3>.slot{color:#1E3A8A}
.k-c4{background:var(--c4)}.k-c4>.slot{color:#fff}
.k-c5{background:var(--c5)}.k-c5>.slot{color:#fff}
.shape-p{border-radius:999px}.shape-c{border-radius:50%}
.shape-f{background:transparent;border:3px solid var(--blue);border-radius:22px}
.shape-x{clip-path:polygon(0 0,calc(100% - 64px) 0,100% 64px,100% 100%,0 100%)}
.shape-dg{clip-path:polygon(0 0,100% 0,0 100%)}
.shape-h{clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}
.shape-tri{clip-path:polygon(50% 0,100% 100%,0 100%)}
.shape-trap{clip-path:polygon(10% 0,90% 0,100% 100%,0 100%)}
.shape-arw{clip-path:polygon(0 0,78% 0,100% 50%,78% 100%,0 100%,14% 50%)}
.shape-blob{border-radius:62% 38% 45% 55% / 55% 45% 62% 38%}
.shape-semi{border-radius:999px 999px 0 0}
.shape-semiL{border-radius:999px 0 0 999px}
.b-r{border-radius:18px}
.corner{position:absolute;width:44px;height:44px;border-color:rgba(37,99,235,.5)}
.corner.tl{left:34px;top:34px;border-left:3px solid;border-top:3px solid}
.corner.tr{right:34px;top:34px;border-right:3px solid;border-top:3px solid}
.corner.bl{left:34px;bottom:34px;border-left:3px solid;border-bottom:3px solid}
.corner.br{right:34px;bottom:34px;border-right:3px solid;border-bottom:3px solid}
.pattern-dots,.pattern-grid{position:absolute;inset:0;pointer-events:none}
.pattern-dots{background-image:radial-gradient(#D5E0F5 2px,transparent 2px);background-size:32px 32px}
.pattern-grid{background-image:linear-gradient(#EBF0FA 1px,transparent 1px),linear-gradient(90deg,#EBF0FA 1px,transparent 1px);background-size:64px 64px}
`;

const FIT = `<script>(function(){var s=document.querySelector('.stage'),w=s.parentElement;function fit(){var k=Math.min((innerWidth-56)/1920,(innerHeight-150)/1080);s.style.transform='scale('+k+')';w.style.width=(1920*k)+'px';w.style.height=(1080*k)+'px'}addEventListener('resize',fit);fit()})();</script>`;
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function boxHtml(b) {
  const px = (v) => v.toFixed(1);
  let style = `left:${px(b.x)}px;top:${px(b.y)}px;width:${px(b.w)}px;height:${px(b.h)}px`;
  if (b.rot) style += `;transform:rotate(${b.rot}deg)`;
  if (b.shape === "wave") {
    return `<div style="${style}"><svg viewBox="0 0 1920 140" preserveAspectRatio="none" style="width:100%;height:100%">` +
      `<path d="M0,0 H1920 V40 C1600,120 1280,10 960,50 C640,95 320,25 0,95 Z" fill="#6E9CF3"/></svg></div>`;
  }
  const cls = [`k-${b.kind}`, b.shape !== "r" ? `shape-${b.shape}` : "b-r"].join(" ");
  if (b.kind === "l") {
    const h = Math.max(b.h, 2.5);
    return `<div class="${cls}" style="${style.replace(/height:[\d.]+px/, `height:${px(h)}px`)}"></div>`;
  }
  return `<div class="${cls}" data-slot="${esc(b.slot)}" style="${style}">${b.slot ? `<span class="slot">${esc(b.slot)}</span>` : ""}</div>`;
}

const extrasHtml = (extras) =>
  extras.map((e) =>
    e === "corners" ? `<div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>` :
    e === "grid-bg" ? `<div class="pattern-grid"></div>` :
    e === "dots-bg" ? `<div class="pattern-dots"></div>` : "").join("");

const page = (l) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(l.no)} ${esc(l.title)} · 排版骨架</title><style>${CSS}</style></head><body>
<header><span class="no">${esc(l.no)}</span><h1>${esc(l.title)}</h1><span class="cat">${esc(l.cat)}</span><span class="note">${esc(l.note)}</span></header>
<div class="legend">图例：<b>深蓝</b> 主视觉/强调 · <b>中蓝</b> 辅助 · <b>浅蓝</b> 文字 · <b>描边</b> 留白卡片 · 文字即槽位名</div>
<div class="stage-wrap"><div class="stage">${extrasHtml(l.extras)}${l.boxes.map(boxHtml).join("\n")}</div></div>
${FIT}
</body></html>
`;

mkdirSync(OUT, { recursive: true });
// The folder also holds README.md; replace generated pages only.
for (const entry of readdirSync(OUT)) {
  if (entry.endsWith(".html")) rmSync(join(OUT, entry), { force: true });
}

const oob = [];
for (const l of LAYOUTS) {
  for (const b of l.boxes) {
    if (b.x >= 0 && b.y >= 0 && (b.x + b.w > 1925 || b.y + b.h > 1085)) oob.push(`${l.no} ${l.title} → x=${b.x} y=${b.y} w=${b.w} h=${b.h}`);
  }
}
if (oob.length) console.warn(`[oob] ${oob.length} box(es) exceed the stage:\n  ${oob.join("\n  ")}`);

const used = new Set();
const files = [];
for (const l of LAYOUTS) {
  const slug = `${l.no}-${sanitize(l.title.replace(/[（）()·\s]/g, ""))}`;
  let name = `${slug}.html`;
  for (let n = 2; used.has(name); n += 1) name = `${slug}-${n}.html`;
  used.add(name);
  writeFileSync(join(OUT, name), page(l), "utf8");
  files.push({ name, no: l.no, title: l.title, cat: l.cat });
}

const cards = files.map((f) => `<a class="card" href="${f.name}" target="_blank" rel="noopener">
<div class="thumb"><iframe src="${f.name}" loading="lazy" scrolling="no" tabindex="-1"></iframe></div>
<div class="meta"><b>${esc(f.no)}</b> ${esc(f.title)}<span>${esc(f.cat)}</span></div></a>`).join("\n");

writeFileSync(join(OUT, "index.html"), `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>排版骨架屏 · ${files.length} 个布局</title>
<style>
body{margin:0;background:#EEF2FA;font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:#0F172A}
h1{font-size:22px;padding:26px 32px 6px;margin:0}
p.sub{padding:0 32px 18px;margin:0;color:#64748B;font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:18px;padding:0 32px 40px}
.card{display:block;text-decoration:none;color:inherit;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 8px 22px rgba(30,58,138,.10)}
.card:hover{box-shadow:0 12px 30px rgba(30,58,138,.20)}
.thumb{position:relative;aspect-ratio:16/9;overflow:hidden;background:#fff}
.thumb iframe{position:absolute;left:0;top:0;width:1920px;height:1080px;border:0;transform:scale(.177);transform-origin:0 0;pointer-events:none}
.meta{padding:10px 14px 12px;font-size:14px}.meta b{color:#2563EB;margin-right:6px}.meta span{display:block;color:#94A3B8;font-size:12px;margin-top:2px}
</style></head><body>
<h1>排版骨架屏 · ${files.length} 个布局</h1>
<p class="sub">01–15 由参考图转换（09 含 A/B 两个示例），16–65 为新增 50 种；点击卡片打开 1920×1080 单页 HTML 骨架。</p>
<div class="grid">${cards}</div>
</body></html>
`, "utf8");

console.log(`wrote ${files.length} skeletons + index.html → ${OUT}`);
