import type { CSSProperties } from "react";
import { EffectStyles } from "./EffectStyles";
import { ElementView } from "./ElementView";
import { isPlaceholder, paintCss, round1, type Block, type Deck, type Page } from "../lib/structure";
import { resolveEffect, resolveVisual, type EffectCatalog } from "../lib/animations";

type SlideViewProps = {
  deck: Deck;
  page: Page;
  /** Rendered width in px; the page scales to it. */
  width: number;
  deckId: string;
  /** Page number (1-based); page order is the `pages` array order. */
  pageIndex?: number;
  selectedId?: string | null;
  interactive?: boolean;
  editingId?: string | null;
  onSelect?: (block: Block) => void;
  onStartEdit?: (block: Block) => void;
  onContextMenu?: (block: Block, x: number, y: number) => void;
  onCommitText?: (block: Block, content: string) => void;
  onCancelEdit?: () => void;
  /** Effect catalogue used to resolve timeline entries and visual effects. */
  catalog?: EffectCatalog;
  /** Block ids still hidden by the presentation step machine. */
  hiddenIds?: ReadonlySet<string> | null;
};

/** Page background: `bg` is a paint, and an absent / transparent background reads as white paper. */
export function pageBackground(page: Page | null | undefined): string {
  if (!page?.bg) return "#ffffff";
  const css = paintCss(page.bg);
  return css === "transparent" ? "#ffffff" : css;
}

export function SlideView({
  deck,
  page,
  width,
  deckId,
  pageIndex = 0,
  selectedId,
  interactive = false,
  editingId,
  onSelect,
  onStartEdit,
  onContextMenu,
  onCommitText,
  onCancelEdit,
  catalog,
  hiddenIds,
}: SlideViewProps) {
  const scale = width / deck.canvas.w;
  const height = deck.canvas.h * scale;

  const shellStyle: CSSProperties = { width, height };
  const slideStyle: CSSProperties = {
    width: deck.canvas.w,
    height: deck.canvas.h,
    transform: `scale(${round1(scale * 10000) / 10000})`,
    background: pageBackground(page),
  };

  const rules: string[] = [];

  // `page.timeline` is the ordered entrance track; a target may appear more than once, the last one wins.
  const entryByTarget = new Map<string, NonNullable<Page["timeline"]>[number]>();
  for (const entry of page.timeline ?? []) {
    if (entry && typeof entry.target === "string") entryByTarget.set(entry.target, entry);
  }

  const effectFor = (blockId: string): { className: string | null; hidden: boolean } => {
    const hidden = Boolean(hiddenIds?.has(blockId));
    const entry = entryByTarget.get(blockId);
    if (!entry || !catalog) return { className: null, hidden };
    const resolved = resolveEffect(catalog, entry, "entrance");
    if (resolved) rules.push(resolved.css);
    return { className: resolved?.className ?? null, hidden };
  };

  // Ghost text boxes (an empty text layer with no fill or stroke) stay hidden, but a selected or
  // currently edited one is still mounted so it can be reached with the mouse.
  const visible = page.blocks.filter(
    (block) => !isPlaceholder(block) || block.id === selectedId || block.id === editingId,
  );

  return (
    <div className="slide-shell" style={shellStyle}>
      <div className="slide" style={slideStyle} data-slide={pageIndex}>
        {visible.map((block, index) => {
          const effect = effectFor(block.id);
          const visual = catalog
            ? (block.effects ?? [])
                .map((item) => resolveVisual(catalog, item))
                .filter((item): item is NonNullable<typeof item> => item !== null)
            : [];
          for (const item of visual) rules.push(item.css);
          return (
            <ElementView
              key={`${block.id}-${index}-${block.frame.x}-${block.frame.y}`}
              deckId={deckId}
              block={block}
              z={index}
              selected={selectedId === block.id}
              interactive={interactive}
              editing={editingId !== undefined && editingId !== null && editingId === block.id}
              animationClass={effect.hidden ? null : effect.className}
              effectClasses={visual.map((item) => item.className)}
              hidden={effect.hidden}
              onSelect={onSelect}
              onStartEdit={onStartEdit}
              onContextMenu={onContextMenu}
              onCommitText={onCommitText}
              onCancelEdit={onCancelEdit}
              effectFor={effectFor}
            />
          );
        })}
        <EffectStyles rules={rules} />
      </div>
    </div>
  );
}