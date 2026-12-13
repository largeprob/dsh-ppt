import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { asset } from "./assets";
import "./intro.css";

const COLS = 12;
const FRAME_W = 192;
const FRAME_H = 108;
const FRAMES = 137;
const DURATION = 2150;
const LINGER = 4700;
const FADE = 780;

type Star = {
  left: string;
  top: string;
  size: number;
  opacity: number;
  twinkle: string;
  delay: string;
  kind: "dot" | "spark" | "mote";
};

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Full-panel entry animation, ported 1:1 from the reference dashboard's intro overlay. */
export function IntroOverlay({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    window.setTimeout(onDone, FADE);
  };

  const stars = useMemo<Star[]>(() => {
    const random = seeded(7);
    return Array.from({ length: 90 }, (_, index) => {
      const kind: Star["kind"] = index % 9 === 0 ? "spark" : index % 4 === 0 ? "mote" : "dot";
      return {
        left: `${(random() * 100).toFixed(2)}%`,
        top: `${(random() * 100).toFixed(2)}%`,
        size: 1.2 + random() * 2.4,
        opacity: 0.35 + random() * 0.6,
        twinkle: `${(3 + random() * 5).toFixed(2)}s`,
        delay: `${(-random() * 8).toFixed(2)}s`,
        kind,
      };
    });
  }, []);

  const bokeh = useMemo(() => {
    const random = seeded(13);
    return Array.from({ length: 7 }, () => ({
      left: `${(10 + random() * 80).toFixed(2)}%`,
      top: `${(18 + random() * 62).toFixed(2)}%`,
      size: 28 + random() * 90,
      opacity: 0.12 + random() * 0.3,
      float: `${(12 + random() * 10).toFixed(2)}s`,
    }));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(finish, LINGER);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") finish();
    };
    window.addEventListener("keydown", onKey);

    let raf = 0;
    const canvas = canvasRef.current;
    const context = canvas ? canvas.getContext("2d") : null;
    let image: HTMLImageElement | null = null;
    let start = 0;

    if (canvas && context) {
      image = new Image();
      image.onload = () => {
        const tick = (now: number) => {
          if (!start) start = now;
          const progress = Math.min(1, (now - start) / DURATION);
          const frame = Math.min(FRAMES - 1, Math.floor(progress * FRAMES));
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.globalCompositeOperation = "lighter";
          context.drawImage(
            image as HTMLImageElement,
            (frame % COLS) * FRAME_W,
            Math.floor(frame / COLS) * FRAME_H,
            FRAME_W,
            FRAME_H,
            0,
            0,
            canvas.width,
            canvas.height,
          );
          context.globalCompositeOperation = "source-over";
          if (progress < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      };
      image.src = asset("breach-sheet.png");
    }

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`dsh-ppt-intro go${leaving ? " is-out" : ""}`}
      aria-hidden="true"
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target === event.currentTarget || target.closest(".scene")) finish();
      }}
    >
      <span className="orb o1" />
      <span className="orb o2" />
      <span className="orb o3" />
      <div className="nebula" />
      <div className="stars">
        {stars.map((star, index) => (
          <i
            key={index}
            className={star.kind === "dot" ? undefined : star.kind}
            style={
              {
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                "--o": star.opacity,
                "--tw": star.twinkle,
                "--td": star.delay,
                "--rd": star.twinkle,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="bokeh-fg">
        {bokeh.map((boke, index) => (
          <i
            key={index}
            style={
              {
                left: boke.left,
                top: boke.top,
                width: boke.size,
                height: boke.size,
                opacity: boke.opacity,
                "--fd": boke.float,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <span className="comet" />
      <div className="grain" />
      <div className="scene">
        <div className="breach-wrap">
          <canvas ref={canvasRef} className="breach" width={1382} height={778} />
        </div>
      </div>
      <div className="copy">
        <h2>
          使用 <b>DSH-PPT</b> 快速构建 PPT
        </h2>
        <p>AI 驱动的演示文稿工作台</p>
      </div>
      <div className="mist" />
      <button className="skip" type="button" onClick={finish}>
        跳过
      </button>
    </div>
  );
}