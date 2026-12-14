import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import "./workspace.css";
import "./editor.css";
import "./chrome.css";

import { SlideView } from "./components/SlideView";
import { Inspector } from "./components/Inspector";
import { Ribbon, type RibbonTab } from "./components/Ribbon";
import { ContextMenu, type MenuItem } from "./components/ContextMenu";
import { Presenter } from "./components/Presenter";
import { loadDeckFonts, type FontLoadState } from "./lib/fonts";
import { setMediaWorkspace } from "./lib/structure";
import {
  imageLayer,
  isPlaceholder,
  kindLabel,
  pageLabel,
  paintObject,
  textLayer,
  videoLayer,
  type Block,
  type Deck,
  type DeckMeta,
  type Page,
  type TextStyle,
} from "./lib/structure";
import {
  alignBlock,
  createChartBlock,
  createImageBlock,
  createShapeBlock,
  createTextBlock,
  createVideoBlock,
  duplicateBlock,
  insertBlock,
  isFullBleed,
  moveBlockLayer,
  moveTimelineEntry,
  patchBlock,
  patchBlockAnimation,
  patchPage,
  patchTextStyle,
  removeBlock,
  setBlockAnimation,
  setBlockText,
  timelineFor,
  type Align,
  type BlockPatch,
} from "./lib/editor";
import type { ChartKind } from "./lib/chart-option";
import {
  fallbackCatalog,
  normalizeCatalog,
  normalizeTransition,
  withParams,
  withUsage,
  type AnimationTrigger,
  type EffectCatalog,
  type EffectParams,
  type ElementEffect,
  type SlideEffect,
  type VisualEffect,
} from "./lib/animations";
import { configureWorkspace, imageSize, loadEffects, loadStructure, saveStructure, uploadMedia, type UploadedMedia } from "./lib/api";

/** Canvas breathing room around the page (px). Overflowing shapes stay visible inside it. */
const STAGE_MARGIN = 96;
const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
const SAVE_DELAY = 700;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 1000) / 1000));
}

function useInView(root: globalThis.Element | null) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root, rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [root, visible]);

  return [ref, visible] as const;
}

function Thumbnail({
  deck,
  page,
  index,
  deckId,
  current,
  onPick,
}: {
  deck: Deck;
  page: Page;
  index: number;
  deckId: string;
  current: boolean;
  onPick: () => void;
}) {
  const [ref, visible] = useInView(null);
  const frameRef = useRef<HTMLSpanElement | null>(null);
  const [frameWidth, setFrameWidth] = useState(0);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const measure = () => setFrameWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      className="thumb"
      data-current={current ? "true" : "false"}
      onClick={onPick}
      title={pageLabel(page)}
    >
      <span className="thumb-frame" ref={frameRef}>
        {visible && frameWidth > 0 ? (
          <span className="thumb-preview">
            <SlideView deck={deck} page={page} pageIndex={index} width={frameWidth} deckId={deckId} interactive={false} />
          </span>
        ) : null}
      </span>
      <span className="thumb-meta">
        <span className="thumb-num">{String(index + 1).padStart(2, "0")}</span>
        <span className="thumb-title">{pageLabel(page)}</span>
      </span>
    </button>
  );
}

/** Swaps the media of a block: its image/video layer when it has one, otherwise a picture fill. */
function withReplacedMedia(block: Block, uploaded: UploadedMedia, natural?: { width: number; height: number }): BlockPatch {
  const media = imageLayer(block) ?? videoLayer(block);
  const layers = block.content ?? [];

  if (uploaded.kind === "image") {
    if (media) {
      const next =
        media.type === "image"
          ? { ...media, src: uploaded.file, srcW: natural?.width ?? media.srcW, srcH: natural?.height ?? media.srcH }
          : { type: "image" as const, src: uploaded.file, srcW: natural?.width, srcH: natural?.height };
      return { content: layers.map((layer) => (layer === media ? next : layer)) };
    }
    const paint = paintObject(block.fill);
    if (paint?.kind === "picture") return { fill: { ...paint, src: uploaded.file } };
    return { content: [...layers, { type: "image", src: uploaded.file, srcW: natural?.width, srcH: natural?.height }] };
  }

  if (media) {
    return {
      content: layers.map((layer) => (layer === media ? { type: "video" as const, src: uploaded.file } : layer)),
    };
  }
  return { content: [...layers, { type: "video", src: uploaded.file }] };
}

export type WorkspaceTemplate = { id: string; name: string; pages: number; bytes: number; updatedAt: string };

export default function WorkspaceView({
  workspace,
  template,
  kind = "template",
  onBack,
}: {
  workspace: string;
  template: WorkspaceTemplate;
  kind?: "template" | "creation";
  onBack: () => void;
}) {
  configureWorkspace(workspace, kind);
  setMediaWorkspace(workspace, kind);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [meta, setMeta] = useState<DeckMeta | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(0.5);
  const [fontsState, setFontsState] = useState<FontLoadState | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<RibbonTab | null>("file");
  const [catalog, setCatalog] = useState<EffectCatalog>(() => fallbackCatalog());
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [menu, setMenu] = useState<{ x: number; y: number; blockId: string } | null>(null);
  const [presenting, setPresenting] = useState(false);

  const deckId = template.id;
  const saveTimer = useRef<number | null>(null);
  const latestDeck = useRef<Deck | null>(null);


  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setDeck(null);
    setMeta(null);
    setError(null);
    setCurrent(0);
    setSelectedId(null);
    setEditingId(null);

    Promise.all([loadStructure(deckId), loadEffects()])
      .then(([structure, rawCatalog]) => {
        if (cancelled) return;
        setMeta({
          id: deckId,
          name: template.name,
          slideCount: structure.pages.length,
          width: structure.canvas.w,
          height: structure.canvas.h,
          createdAt: template.updatedAt,
          sourceBytes: template.bytes,
          fonts: [],
          source: "bundle",
          mediaCount: 0,
          missingMedia: 0,
        });
        setDeck(structure);
        setCatalog(normalizeCatalog(rawCatalog));
        latestDeck.current = structure;
        setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "加载失败");
      });

    return () => {
      cancelled = true;
    };
  }, [deckId]);

  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    void loadDeckFonts(meta.id, meta.fonts, (state) => {
      if (!cancelled) {
        setFontsState({ ...state, failed: [...state.failed] });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [meta]);

  const flushSave = useCallback(() => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const target = latestDeck.current;
    if (!target || !deckId) return;
    setSaveState("saving");
    void saveStructure(deckId, target)
      .then(() => setSaveState("saved"))
      .catch(() => setSaveState("error"));
  }, [deckId]);

  const commitDeck = useCallback(
    (next: Deck) => {
      latestDeck.current = next;
      setDeck(next);
      setSaveState("saving");
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        const target = latestDeck.current;
        if (!target) return;
        void saveStructure(deckId, target)
          .then(() => setSaveState("saved"))
          .catch(() => setSaveState("error"));
      }, SAVE_DELAY);
    },
    [deckId],
  );

  useEffect(
    () => () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    },
    [],
  );

  const centerPage = useCallback(() => {
    const stage = stageRef.current;
    const shell = stage?.querySelector<HTMLElement>(".canvas .slide-shell");
    if (!stage || !shell) return;
    const sr = stage.getBoundingClientRect();
    const hr = shell.getBoundingClientRect();
    stage.scrollLeft += hr.left + hr.width / 2 - (sr.left + sr.width / 2);
    stage.scrollTop += hr.top + hr.height / 2 - (sr.top + sr.height / 2);
  }, []);

  const fit = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !deck) return;
    const rect = stage.getBoundingClientRect();
    const availableW = Math.max(240, rect.width - STAGE_MARGIN * 2);
    const availableH = Math.max(160, rect.height - STAGE_MARGIN * 2);
    const next = Math.min(availableW / deck.canvas.w, availableH / deck.canvas.h);
    setScale(clampScale(next));
    requestAnimationFrame(() => requestAnimationFrame(centerPage));
  }, [deck, centerPage]);

  useEffect(() => {
    if (!deck) return;
    fit();
    const onResize = () => fit();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [deck, fit]);

  const page = deck && deck.pages.length > 0 ? deck.pages[Math.min(current, deck.pages.length - 1)] : null;
  const selectedIndex = useMemo(
    () => (page && selectedId ? page.blocks.findIndex((block) => block.id === selectedId) : -1),
    [page, selectedId],
  );
  const selectedBlock = useMemo(
    () => (page && selectedIndex >= 0 ? page.blocks[selectedIndex] : null),
    [page, selectedIndex],
  );

  const goTo = useCallback(
    (index: number) => {
      if (!deck) return;
      setCurrent(Math.max(0, Math.min(deck.pages.length - 1, index)));
      setSelectedId(null);
      setEditingId(null);
      requestAnimationFrame(() => requestAnimationFrame(centerPage));
    },
    [deck, centerPage],
  );

  const anchorRef = useRef<{ clientX: number; clientY: number; sx: number; sy: number } | null>(null);

  /* Like PowerPoint: clicking anywhere that is not a shape (page margin, canvas gutters,
     background paper) drops the selection. Capture phase so it still runs when a shape
     swallows the event with stopPropagation. */
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".slide-el")) return;
      if (target.closest(".topbar, .ribbon, .rail, .inspector, .stage-foot, .ctx-menu, .presenter")) return;
      setSelectedId(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  /* A full-bleed picture is the page's own background: clicking it means "click the page", i.e.
     clear the selection instead of boxing the whole sheet. */
  const selectBlock = useCallback(
    (block: Block) => {
      if (deck && isFullBleed(deck, block)) {
        setSelectedId(null);
        return;
      }
      setSelectedId(block.id);
      setEditingId(null);
      setMenu(null);
    },
    [deck],
  );

  /** Zoom around a viewport point so the slide content under the cursor stays put. */
  const zoomTo = useCallback(
    (nextScale: number, clientX: number, clientY: number) => {
      const stage = stageRef.current;
      const shell = stage?.querySelector<HTMLElement>(".slide-shell");
      const clamped = clampScale(nextScale);
      if (!stage || !shell) {
        setScale(clamped);
        return;
      }
      const rect = shell.getBoundingClientRect();
      anchorRef.current = { clientX, clientY, sx: (clientX - rect.left) / scale, sy: (clientY - rect.top) / scale };
      setScale(clamped);
    },
    [scale],
  );

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    anchorRef.current = null;
    const stage = stageRef.current;
    const shell = stage?.querySelector<HTMLElement>(".slide-shell");
    if (!stage || !shell) return;
    const rect = shell.getBoundingClientRect();
    stage.scrollLeft += rect.left + anchor.sx * scale - anchor.clientX;
    stage.scrollTop += rect.top + anchor.sy * scale - anchor.clientY;
  }, [scale]);

  const zoomBy = useCallback(
    (factor: number) => {
      const stage = stageRef.current;
      if (!stage) {
        setScale((prev) => clampScale(prev * factor));
        return;
      }
      const rect = stage.getBoundingClientRect();
      zoomTo(scale * factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    },
    [scale, zoomTo],
  );

  // Ctrl/⌘ + wheel zooms the canvas (a native non-passive listener keeps preventDefault legal).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(scale * (event.deltaY < 0 ? 1.08 : 1 / 1.08), event.clientX, event.clientY);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [scale, zoomTo]);

  // Space / middle-button drag pans the canvas, like PowerPoint's hand tool.
  const spaceRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [panning, setPanning] = useState(false);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
    const onDown = (event: KeyboardEvent) => {
      // The presenter owns Space (page turn) while it is open.
      if (presenting || event.code !== "Space" || isTypingTarget(event.target)) return;
      spaceRef.current = true;
      setSpaceHeld(true);
      if (event.target === document.body) event.preventDefault();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [presenting]);

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const panWithMiddle = event.button === 1;
    const panWithSpace = event.button === 0 && spaceRef.current;
    if (!panWithMiddle && !panWithSpace) return;
    const stage = stageRef.current;
    if (!stage) return;
    event.preventDefault();
    // Capture phase: elements stop pointerdown propagation to handle selection, and a pan must win.
    event.stopPropagation();
    panRef.current = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    setPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const stage = stageRef.current;
    if (!pan || !stage) return;
    stage.scrollLeft = pan.left - (event.clientX - pan.x);
    stage.scrollTop = pan.top - (event.clientY - pan.y);
  };

  const endPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current) return;
    panRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (editingId) return;
      // The presenter owns the keyboard while it is open (arrows / Esc / Home / End).
      if (presenting) return;
      if (event.ctrlKey || event.metaKey) {
        if (event.key === "s") {
          event.preventDefault();
          flushSave();
          return;
        }
        if (event.key === "=" || event.key === "+") {
          event.preventDefault();
          zoomBy(1.1);
        } else if (event.key === "-") {
          event.preventDefault();
          zoomBy(1 / 1.1);
        } else if (event.key === "0") {
          event.preventDefault();
          fit();
        }
        return;
      }
      if (event.key === "F5") {
        event.preventDefault();
        setPresenting(true);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        goTo(current + 1);
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        goTo(current - 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        goTo(0);
      } else if (event.key === "End") {
        event.preventDefault();
        goTo(deck ? deck.pages.length - 1 : 0);
      } else if (event.key === "Escape") {
        setSelectedId(null);
        setMenu(null);
        setEditingId(null);
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
        event.preventDefault();
        if (deck) commitDeck(removeBlock(deck, current, selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, deck, editingId, fit, flushSave, goTo, presenting, zoomBy, selectedId, commitDeck]);

  const visibleCount = page ? page.blocks.filter((block) => !isPlaceholder(block)).length : 0;

  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const block of page?.blocks ?? []) {
      const label = kindLabel(block);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [page]);

  /* Spill (in page px) = how far rendered blocks reach outside the page box. Measured from the DOM
     once per page, because rotated/grouped blocks have a visual box the raw frame does not describe.
     Drives the canvas pads so spill is always reachable. */
  const [spill, setSpill] = useState({ top: 0, right: 0, bottom: 0, left: 0 });

  useLayoutEffect(() => {
    const shell = stageRef.current?.querySelector<HTMLElement>(".canvas .slide-shell");
    if (!shell || !deck || !page) return;
    const sr = shell.getBoundingClientRect();
    const unit = sr.width / deck.canvas.w || 1;
    let left = 0;
    let top = 0;
    let right = 0;
    let bottom = 0;
    for (const node of Array.from(shell.querySelectorAll<HTMLElement>(".slide-el"))) {
      const er = node.getBoundingClientRect();
      left = Math.max(left, (sr.left - er.left) / unit);
      top = Math.max(top, (sr.top - er.top) / unit);
      right = Math.max(right, (er.right - sr.right) / unit);
      bottom = Math.max(bottom, (er.bottom - sr.bottom) / unit);
    }
    setSpill((prev) => {
      const same =
        Math.abs(prev.left - left) < 0.5 &&
        Math.abs(prev.top - top) < 0.5 &&
        Math.abs(prev.right - right) < 0.5 &&
        Math.abs(prev.bottom - bottom) < 0.5;
      return same ? prev : { top, right, bottom, left };
    });
  }, [deck, page]);

  const pads = useMemo(() => {
    const cap = 700;
    const grow = (amount: number) => Math.round(STAGE_MARGIN + Math.min(cap, Math.max(0, amount)) * scale);
    return { top: grow(spill.top), right: grow(spill.right), bottom: grow(spill.bottom), left: grow(spill.left) };
  }, [spill, scale]);

  /* ------------------------------- editing ------------------------------- */

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<string | null>(null);

  const insert = useCallback(
    (block: Block | null) => {
      if (!deck || !block) return;
      commitDeck(insertBlock(deck, current, block));
      setSelectedId(block.id);
      setEditingId(null);
    },
    [commitDeck, current, deck],
  );

  const onInsertText = useCallback(() => {
    if (!deck) return;
    const font = page?.blocks
      .map((block) => textLayer(block)?.style?.font)
      .find((value): value is string => typeof value === "string");
    const block = createTextBlock(deck, font);
    insert(block);
    setEditingId(block.id);
  }, [current, deck, insert, page]);

  const onInsertShape = useCallback(
    (shape: "rect" | "ellipse" | "line") => {
      if (!deck) return;
      insert(createShapeBlock(deck, shape));
    },
    [deck, insert],
  );

  const onInsertChart = useCallback(
    (kind: ChartKind) => {
      if (!deck) return;
      insert(createChartBlock(deck, kind));
    },
    [deck, insert],
  );

  const pickMedia = useCallback(
    async (file: File, mode: "image" | "video" | "replace") => {
      if (!deck) return;
      try {
        const uploaded = await uploadMedia(deckId, file);
        if (mode === "replace") {
          const targetId = replaceTargetRef.current;
          if (!targetId) return;
          const block = page?.blocks.find((item) => item.id === targetId);
          if (!block) return;
          const natural = uploaded.kind === "image" ? await imageSize(file) : undefined;
          commitDeck(patchBlock(deck, current, targetId, withReplacedMedia(block, uploaded, natural)));
          return;
        }

        if (uploaded.kind === "image") {
          const natural = await imageSize(file);
          insert(createImageBlock(uploaded.file, natural.width, natural.height, deck));
        } else {
          insert(createVideoBlock(uploaded.file, deck));
        }
      } catch {
        setSaveState("error");
      } finally {
        replaceTargetRef.current = null;
      }
    },
    [commitDeck, current, deck, deckId, insert, page],
  );

  const onCommitText = useCallback(
    (block: Block, content: string) => {
      if (!deck) return;
      commitDeck(setBlockText(deck, current, block.id, content));
      setEditingId(null);
    },
    [commitDeck, current, deck],
  );

  const onContextMenu = useCallback((block: Block, x: number, y: number) => {
    setSelectedId(block.id);
    setMenu({ x, y, blockId: block.id });
  }, []);

  const menuItems: MenuItem[] = useMemo(() => {
    if (!menu || !deck || !page) return [];
    const block = page.blocks.find((item) => item.id === menu.blockId);
    if (!block) return [];
    const isText = textLayer(block) !== null;
    const isImage = imageLayer(block) !== null || paintObject(block.fill)?.kind === "picture";
    const isVideo = videoLayer(block) !== null;
    return [
      ...(isText
        ? [
            {
              label: "编辑文字",
              onPick: () => {
                setSelectedId(block.id);
                setEditingId(block.id);
              },
            },
          ]
        : []),
      ...(isImage || isVideo
        ? [
            {
              label: isVideo ? "替换视频…" : "替换图片…",
              onPick: () => {
                replaceTargetRef.current = block.id;
                replaceInputRef.current?.click();
              },
            },
          ]
        : []),
      {
        label: "复制",
        onPick: () => {
          const result = duplicateBlock(deck, current, menu.blockId);
          commitDeck(result.deck);
          setSelectedId(result.id);
        },
      },
      { label: "上移一层", onPick: () => commitDeck(moveBlockLayer(deck, current, menu.blockId, 1)) },
      { label: "下移一层", onPick: () => commitDeck(moveBlockLayer(deck, current, menu.blockId, -1)) },
      { label: "", separator: true, onPick: () => undefined },
      {
        label: "删除",
        danger: true,
        onPick: () => {
          commitDeck(removeBlock(deck, current, menu.blockId));
          setSelectedId(null);
        },
      },
    ];
  }, [commitDeck, current, deck, menu, page]);

  /* ------------------------------- animation ------------------------------- */

  const currentElementEffect: ElementEffect | null = useMemo(() => {
    if (!selectedBlock) return null;
    const entry = timelineFor(page, selectedBlock.id);
    if (!entry) return null;
    const position = (page?.timeline ?? []).findIndex((item) => item && item.target === selectedBlock.id);
    return { ...entry, order: position >= 0 ? position + 1 : undefined };
  }, [page, selectedBlock]);
  const currentSlideEffect: SlideEffect | null = page ? normalizeTransition(page.transition) : null;

  const onElementEffect = useCallback(
    (effect: ElementEffect | null) => {
      if (!deck || !selectedBlock) return;
      commitDeck(setBlockAnimation(deck, current, selectedBlock.id, effect ?? null));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onElementTiming = useCallback(
    (patch: { durationMs?: number; delayMs?: number; trigger?: AnimationTrigger; order?: number }) => {
      if (!deck || !selectedBlock) return;
      const { order, ...timing } = patch;
      let next = deck;
      if (order !== undefined) next = moveTimelineEntry(next, current, selectedBlock.id, order);
      if (timing.durationMs !== undefined || timing.delayMs !== undefined || timing.trigger !== undefined) {
        next = patchBlockAnimation(next, current, selectedBlock.id, timing);
      }
      if (next !== deck) commitDeck(next);
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onElementParams = useCallback(
    (params: EffectParams) => {
      if (!deck || !selectedBlock) return;
      commitDeck(patchBlockAnimation(deck, current, selectedBlock.id, { params }));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onSlideEffect = useCallback(
    (effect: SlideEffect | null) => {
      if (!deck || !page) return;
      commitDeck(patchPage(deck, current, { transition: effect ?? undefined }));
    },
    [commitDeck, current, deck, page],
  );

  const onSlideTiming = useCallback(
    (patch: { durationMs?: number; delayMs?: number }) => {
      if (!deck || !page || !currentSlideEffect) return;
      commitDeck(patchPage(deck, current, { transition: withUsage(currentSlideEffect, patch) }));
    },
    [commitDeck, current, currentSlideEffect, deck, page],
  );

  const onSlideParams = useCallback(
    (params: EffectParams) => {
      if (!deck || !currentSlideEffect) return;
      commitDeck(patchPage(deck, current, { transition: withParams(currentSlideEffect, params) }));
    },
    [commitDeck, current, currentSlideEffect, deck],
  );

  const onApplyTransitionAll = useCallback(() => {
    if (!deck || !currentSlideEffect) return;
    const transition = currentSlideEffect;
    commitDeck({ ...deck, pages: deck.pages.map((item) => ({ ...item, transition })) });
  }, [commitDeck, currentSlideEffect, deck]);

  const elementVisuals: VisualEffect[] = selectedBlock?.effects ?? [];

  const onVisualToggle = useCallback(
    (effectId: string) => {
      if (!deck || !selectedBlock) return;
      const existing = selectedBlock.effects ?? [];
      const next = existing.some((item) => item.effect === effectId)
        ? existing.filter((item) => item.effect !== effectId)
        : [...existing, { effect: effectId }];
      commitDeck(patchBlock(deck, current, selectedBlock.id, { effects: next.length > 0 ? next : undefined }));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onVisualParams = useCallback(
    (effectId: string, params: EffectParams) => {
      if (!deck || !selectedBlock) return;
      const next = (selectedBlock.effects ?? []).map((item) => (item.effect === effectId ? { ...item, params } : item));
      commitDeck(patchBlock(deck, current, selectedBlock.id, { effects: next }));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onRemoveEffect = useCallback(
    (index: number) => {
      if (!deck || !selectedBlock) return;
      const next = (selectedBlock.effects ?? []).filter((_, itemIndex) => itemIndex !== index);
      commitDeck(patchBlock(deck, current, selectedBlock.id, { effects: next.length > 0 ? next : undefined }));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onPatchBlock = useCallback(
    (patch: BlockPatch) => {
      if (!deck || !selectedBlock) return;
      commitDeck(patchBlock(deck, current, selectedBlock.id, patch));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onPatchTextStyle = useCallback(
    (patch: Partial<TextStyle>) => {
      if (!deck || !selectedBlock) return;
      commitDeck(patchTextStyle(deck, current, selectedBlock.id, patch));
    },
    [commitDeck, current, deck, selectedBlock],
  );

  const onAlign = useCallback(
    (align: Align) => {
      if (!deck || !selectedId) return;
      commitDeck(alignBlock(deck, current, selectedId, align));
    },
    [commitDeck, current, deck, selectedId],
  );

  return (
    <div className="dsh-ppt-workspace">
    <div className="app">
      <header className="topbar">
        <button type="button" className="ws-back" title="返回上一级" aria-label="返回上一级" onClick={onBack}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5 8 12l7 7" />
          </svg>
        </button>
        <span className="topbar-name" title={meta?.name}>
          {meta ? `${meta.name} · ${meta.slideCount} 页 · ${meta.width}×${meta.height}` : "加载中…"}
        </span>
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={() => onBack()}>
          导入 / 结构包
        </button>
      </header>

      <Ribbon
        tab={tab}
        onTabChange={setTab}
        deckId={deckId}
        deckName={meta?.name ?? "未命名"}
        source={meta?.source}
        missingMedia={meta?.missingMedia}
        hasSelection={Boolean(selectedBlock)}
        saveState={saveState}
        onImport={() => onBack()}
        onSave={flushSave}
        onDuplicate={() => {
          if (!deck || !selectedId) return;
          const result = duplicateBlock(deck, current, selectedId);
          commitDeck(result.deck);
          setSelectedId(result.id);
        }}
        onDelete={() => {
          if (!deck || !selectedId) return;
          commitDeck(removeBlock(deck, current, selectedId));
          setSelectedId(null);
        }}
        onLayer={(delta) => {
          if (!deck || !selectedId) return;
          commitDeck(moveBlockLayer(deck, current, selectedId, delta));
        }}
        onAlign={onAlign}
        onInsertText={onInsertText}
        onInsertImage={() => imageInputRef.current?.click()}
        onInsertVideo={() => videoInputRef.current?.click()}
        onInsertShape={onInsertShape}
        onInsertChart={onInsertChart}
        elementEffect={currentElementEffect}
        onElementEffect={onElementEffect}
        onElementTiming={onElementTiming}
        onElementParams={onElementParams}
        elementVisuals={elementVisuals}
        onVisualToggle={onVisualToggle}
        onVisualParams={onVisualParams}
        slideEffect={currentSlideEffect}
        onSlideEffect={onSlideEffect}
        onSlideTiming={onSlideTiming}
        onSlideParams={onSlideParams}
        catalog={catalog}
        onApplyTransitionAll={onApplyTransitionAll}
        onPreview={() => setPresenting(true)}
        onPresent={() => setPresenting(true)}
      />

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pickMedia(file, "image");
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pickMedia(file, "video");
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pickMedia(file, "replace");
        }}
      />

      <div className="body">
        <aside className="rail" aria-label="页面列表">
          <div className="rail-head">
            <span>页面</span>
            <span>{deck ? deck.pages.length : 0}</span>
          </div>
          <div className="rail-list">
            {deck
              ? deck.pages.map((item, index) => (
                  <Thumbnail
                    key={index}
                    deck={deck}
                    page={item}
                    index={index}
                    deckId={deckId}
                    current={index === current}
                    onPick={() => goTo(index)}
                  />
                ))
              : null}
          </div>
        </aside>

        <div className="stage-wrap">
          <div
            className={`stage${panning ? " is-panning" : spaceHeld ? " is-pan-ready" : ""}`}
            ref={stageRef}
            onPointerDownCapture={onStagePointerDown}
            onPointerMove={onStagePointerMove}
            onPointerUp={endPan}
            onPointerCancel={endPan}
          >
            {error ? (
              <div className="stage-message">
                <strong>无法打开这个演示文稿</strong>
                <p>{error}</p>
                <button type="button" className="btn primary" onClick={onBack}>
                  返回模板列表
                </button>
              </div>
            ) : !ready || !deck || !page ? (
              <div className="stage-message">
                <span className="spinner" />
                <p>正在渲染页面…</p>
              </div>
            ) : (
              <div className="canvas-wrap" style={{ padding: `${pads.top}px ${pads.right}px ${pads.bottom}px ${pads.left}px` }}>
                <div className="canvas" onPointerDown={() => setSelectedId(null)}>
                  <SlideView
                    deck={deck}
                    page={page}
                    pageIndex={current}
                    width={deck.canvas.w * scale}
                    deckId={deckId}
                    selectedId={selectedId}
                    interactive
                    catalog={catalog}
                    editingId={editingId}
                    onSelect={selectBlock}
                    onStartEdit={(block) => {
                      setSelectedId(block.id);
                      setEditingId(block.id);
                    }}
                    onContextMenu={onContextMenu}
                    onCommitText={onCommitText}
                    onCancelEdit={() => setEditingId(null)}
                  />
                </div>
              </div>
            )}
          </div>

          <Inspector
            block={selectedBlock}
            pageIndex={current}
            index={selectedIndex}
            catalog={catalog}
            onPatch={onPatchBlock}
            onPatchTextStyle={onPatchTextStyle}
            onRemoveEffect={onRemoveEffect}
            onClear={() => setSelectedId(null)}
          />

          <footer className="stage-foot">
            <div className="zoom">
              <button type="button" onClick={() => zoomBy(1 / 1.1)} title="缩小 (Ctrl -)">
                −
              </button>
              <span className="zoom-val">{Math.round(scale * 100)}%</span>
              <button type="button" onClick={() => zoomBy(1.1)} title="放大 (Ctrl +)">
                +
              </button>
            </div>
            <button
              type="button"
              className="btn ghost"
              style={{ height: 24 }}
              onClick={() => {
                const stage = stageRef.current;
                if (!stage) {
                  setScale(1);
                  return;
                }
                const rect = stage.getBoundingClientRect();
                zoomTo(1, rect.left + rect.width / 2, rect.top + rect.height / 2);
              }}
              title="实际大小 (1:1)"
            >
              1:1
            </button>
            <button type="button" className="btn ghost" style={{ height: 24 }} onClick={fit} title="适应窗口 (Ctrl 0)">
              适应
            </button>
            <span className="spacer" />
            <span>
              第 <b>{deck ? current + 1 : 0}</b> / {deck?.pages.length ?? 0} 页
            </span>
            <span>·</span>
            <span>{visibleCount} 个块</span>
            {kindCounts.length > 0 ? (
              <span>· {kindCounts.map(([label, count]) => `${label}${count}`).join(" / ")}</span>
            ) : null}
            <span className="spacer" />
            {meta && meta.fonts.length > 0 ? (
              <span>
                字体 {fontsState?.loaded ?? 0}/{meta.fonts.length}
                {fontsState && fontsState.failed.length > 0 ? `（回退 ${fontsState.failed.length}）` : ""}
              </span>
            ) : null}
            <span>← → 翻页 · 双击文字编辑 · 右键元素操作 · F5 放映</span>
          </footer>
        </div>
      </div>

      {menu ? <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} /> : null}

      {presenting && deck && deck.pages.length > 0 ? (
        <Presenter
          deck={deck}
          deckId={deckId}
          catalog={catalog}
          startIndex={current}
          onClose={() => setPresenting(false)}
        />
      ) : null}
    </div>
    </div>
  );
}
