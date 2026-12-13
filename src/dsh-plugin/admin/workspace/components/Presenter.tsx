import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EffectStyles } from "./EffectStyles";
import { SlideView, pageBackground } from "./SlideView";
import {
  normalizeTimeline,
  normalizeTransition,
  resolveEffect,
  timelinePlan,
  type EffectCatalog,
} from "../lib/animations";
import type { Deck } from "../lib/structure";

type Props = {
  deck: Deck;
  deckId: string;
  catalog: EffectCatalog;
  startIndex: number;
  onClose: () => void;
};

/**
 * Full-screen playback. Each page runs a step machine over `page.timeline`: entries are revealed in
 * track order (Enter → / Space / click); once a page has no hidden steps the next step turns the
 * page. The page transition plays on every page turn.
 */
export function Presenter({ deck, deckId, catalog, startIndex, onClose }: Props) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(deck.pages.length - 1, startIndex)));
  const [visit, setVisit] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [size, setSize] = useState(() => ({ width: 0, height: 0 }));

  const page = deck.pages[index];

  useEffect(() => {
    const measure = () => {
      const maxW = Math.max(320, window.innerWidth - 48);
      const maxH = Math.max(200, window.innerHeight - 120);
      const width = Math.min(maxW, (maxH * deck.canvas.w) / deck.canvas.h);
      setSize({ width: Math.round(width), height: Math.round((width * deck.canvas.h) / deck.canvas.w) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [deck.canvas.w, deck.canvas.h]);

  /** One step per timeline entry; `withPrevious` / `afterPrevious` chain onto the current step. */
  const plan = useMemo(
    () => timelinePlan(catalog, normalizeTimeline(page?.timeline)),
    [page, catalog],
  );
  const steps = plan.steps;

  // A page may open with animations that play by themselves (the default "with slide" trigger), so the
  // presenter starts at the first click boundary rather than at zero.
  useEffect(() => {
    setRevealed(plan.autoSteps);
  }, [index, plan.autoSteps]);

  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    for (let step = revealed; step < steps.length; step += 1) {
      for (const target of steps[step]) hidden.add(target);
    }
    return hidden;
  }, [revealed, steps]);

  const next = useCallback(() => {
    if (revealed < steps.length) {
      setRevealed((value) => value + 1);
      return;
    }
    setIndex((prev) => {
      const target = Math.min(deck.pages.length - 1, prev + 1);
      if (target !== prev) setVisit((value) => value + 1);
      return target;
    });
  }, [revealed, steps.length, deck.pages.length]);

  const previous = useCallback(() => {
    if (revealed > 0) {
      setRevealed((value) => value - 1);
      return;
    }
    setIndex((prev) => {
      const target = Math.max(0, prev - 1);
      if (target !== prev) setVisit((value) => value + 1);
      return target;
    });
  }, [revealed]);

  /** Live keyboard handlers; the window listener below stays registered across renders. */
  const keysRef = useRef({ next, previous, setIndex, setVisit, onClose });
  keysRef.current = { next, previous, setIndex, setVisit, onClose };

  useEffect(() => {
    // Registered once and reading the live handlers through the ref: re-subscribing on every render
    // would swap the listener for one a keydown currently being dispatched no longer reaches.
    const onKeyDown = (event: KeyboardEvent) => {
      const keys = keysRef.current;
      if (event.key === "Escape") {
        event.preventDefault();
        keys.onClose();
      } else if (
        event.key === "ArrowRight" ||
        event.key === "PageDown" ||
        event.key === " " ||
        event.key === "Spacebar" ||
        event.code === "Space" ||
        event.key === "Enter"
      ) {
        event.preventDefault();
        keys.next();
      } else if (event.key === "ArrowLeft" || event.key === "PageUp" || event.key === "Backspace") {
        event.preventDefault();
        keys.previous();
      } else if (event.key === "Home") {
        event.preventDefault();
        keys.setIndex(0);
        keys.setVisit((value) => value + 1);
      } else if (event.key === "End") {
        event.preventDefault();
        keys.setIndex(deck.pages.length - 1);
        keys.setVisit((value) => value + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deck.pages.length]);

  const transition = page ? resolveEffect(catalog, normalizeTransition(page.transition), "transition") : null;
  const transitionClass = transition ? ` ${transition.className}` : "";
  const slideStyle = {
    width: size.width,
    height: size.height,
    background: page ? pageBackground(page) : "#111",
  } as React.CSSProperties;

  return (
    <div className="presenter" style={{ background: "#0d0d0f" }} onClick={next}>
      <div className="presenter-stage" onClick={(event) => event.stopPropagation()}>
        {page && size.width > 0 ? (
          <div key={`${index}-${visit}`} className={`presenter-slide${transitionClass}`} style={slideStyle}>
            <EffectStyles rules={[transition?.css]} />
            <SlideView
              deck={deck}
              page={page}
              pageIndex={index}
              width={size.width}
              deckId={deckId}
              interactive={false}
              catalog={catalog}
              hiddenIds={hiddenIds}
            />
          </div>
        ) : null}
      </div>

      <div className="presenter-bar" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="presenter-btn" onClick={previous} disabled={index === 0 && revealed === 0} title="上一页 (←)">
          ‹
        </button>
        <span className="presenter-count">
          {index + 1} / {deck.pages.length}
        </span>
        {steps.length > 0 ? (
          <span className="presenter-count" data-anim-step>
            {revealed} / {steps.length}
          </span>
        ) : null}
        <button
          type="button"
          className="presenter-btn"
          onClick={next}
          disabled={index === deck.pages.length - 1 && revealed >= steps.length}
          title="下一页 (→)"
        >
          ›
        </button>
        <span className="presenter-spacer" />
        <span className="presenter-hint">← → 翻页/播放 · Esc 退出</span>
        <button type="button" className="presenter-btn wide" onClick={onClose}>
          退出放映
        </button>
      </div>
    </div>
  );
}