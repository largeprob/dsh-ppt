import { useEffect, useRef, useState, type ReactNode } from "react";

import { asset } from "./assets";
import { IntroOverlay } from "./IntroOverlay";
import { UpdateButton } from "./UpdateButton";
import type { AdminRoute } from "./context";

import "./styles.css";

const ICONS: Record<AdminRoute, ReactNode> = {
  creations: (
    <svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
      <path d="M4.6 3.2c0-.5.55-.8.97-.55l5.2 3.25c.4.25.4.85 0 1.1L5.57 10.3c-.42.26-.97-.04-.97-.55V3.2Z" />
    </svg>
  ),
  templates: (
    <svg viewBox="2 2 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.2" y="3.2" width="7.4" height="7.4" rx="1.7" />
      <rect x="13.4" y="3.2" width="7.4" height="7.4" rx="1.7" />
      <rect x="3.2" y="13.4" width="7.4" height="7.4" rx="1.7" />
      <rect x="13.4" y="13.4" width="7.4" height="7.4" rx="1.7" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 1024 1024" fill="currentColor" aria-hidden="true">
      <path d="M416.4 958h191.2V849.7c0-12.7 6.4-25.5 19.1-31.9 31.9-12.7 63.7-31.9 89.2-51 12.7-6.4 25.5-6.4 38.2 0l95.6 57.3 95.6-165.7-95.6-57.3C837 588.5 830.6 575.7 837 563c0-19.1 6.4-31.9 6.4-51s0-31.9-6.4-51c0-12.7 6.4-25.5 12.7-31.9l95.6-57.3-95.6-165.7-95.6 57.3c-12.7 6.4-25.5 6.4-38.2 0-25.5-19.1-57.3-38.2-89.2-51-12.7-12.7-19.1-25.5-19.1-38.2V66H416.4v108.3c0 12.7-6.4 25.5-19.1 31.9-31.9 12.7-63.7 31.9-89.2 51-12.7 6.4-25.5 6.4-38.2 0l-95.6-51-95.6 165.6 95.6 57.3c12.7 6.4 19.1 19.1 12.7 31.9 0 19.1-6.4 31.9-6.4 51s0 31.9 6.4 51c6.4 12.7 0 25.5-12.7 31.9l-95.6 57.3 95.6 165.7 95.6-57.3c12.7-6.4 25.5-6.4 38.2 0 25.5 19.1 57.3 38.2 89.2 51 12.7 6.4 19.1 19.1 19.1 31.9V958z M639.4 1021.7H384.6c-19.1 0-31.9-12.7-31.9-31.9v-121c-25.5-12.7-51-25.5-70.1-38.2l-101.9 63.7c-12.7 6.4-31.9 6.4-44.6-12.7L8.6 658.6c-12.7-19.1-6.4-38.2 12.7-44.6l101.9-63.7v-76.5L21.4 410.1c-19.1-6.4-25.5-25.5-12.7-44.6l127.4-223c6.4-12.7 25.5-19.1 44.6-6.4l101.9 63.7c19.1-12.7 44.6-31.9 70.1-38.2V34.1c0-19.1 12.7-31.9 31.9-31.9h254.9c19.1 0 31.9 12.7 31.9 31.9v121.1c25.5 12.7 51 25.5 70.1 38.2l101.9-63.7c12.7-6.4 31.9-6.4 44.6 12.7l127.4 223c12.7 19.1 6.4 38.2-12.7 44.6l-101.9 63.7v76.5l101.9 63.7c12.7 6.4 19.1 25.5 12.7 44.6L888 881.5c-6.4 12.7-25.5 19.1-44.6 12.7l-101.9-63.7c-19.1 12.7-44.6 31.9-70.1 38.2v121.1c-0.1 19.2-12.8 31.9-32 31.9zM512 703.2c-108.3 0-191.2-82.8-191.2-191.2S403.7 320.8 512 320.8 703.2 403.7 703.2 512 620.3 703.2 512 703.2z m0-318.6c-70.1 0-127.4 57.3-127.4 127.4S441.9 639.4 512 639.4 639.4 582.1 639.4 512 582.1 384.6 512 384.6z" />
    </svg>
  ),
};

const NAV: Array<{ id: AdminRoute; label: string }> = [
  { id: "creations", label: "我的创作" },
  { id: "templates", label: "我的模板" },
  { id: "settings", label: "设置" },
];

export default function Root({
  route,
  onNavigate,
  overlay,
  children,
}: {
  route: AdminRoute;
  onNavigate: (route: AdminRoute) => void;
  /** Panel-wide slot outside `.aip-main`, so modals stay centred no matter how far the page scrolled. */
  overlay?: ReactNode;
  children: ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!moreRef.current?.contains(target)) setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [moreOpen]);

  const [intro, setIntro] = useState(() => {
    try {
      return sessionStorage.getItem("dsh-ppt-intro-seen") !== "1";
    } catch {
      return true;
    }
  });

  const finishIntro = () => {
    try {
      sessionStorage.setItem("dsh-ppt-intro-seen", "1");
    } catch {
      // sessionStorage unavailable: the overlay simply replays next time
    }
    setIntro(false);
  };

  return (
    <div className="aip">
      {intro ? <IntroOverlay onDone={finishIntro} /> : null}
      <aside className="aip-sidebar">
        <button type="button" className="aip-brand" onClick={() => onNavigate("creations")} aria-label="dsh-ppt 首页">
          <img src={asset("logo.png")} alt="" width={40} height={37} />
          <span>dsh-ppt（largeprob）</span>
        </button>
        <nav className="aip-side-nav" aria-label="主导航">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`aip-nav-item${route === item.id ? " active" : ""}`}
              aria-current={route === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className="ico" aria-hidden="true">
                {ICONS[item.id]}
              </span>
              {item.label}
            </button>
          ))}
        </nav>
        <UpdateButton />
        <div className="aip-more" ref={moreRef}>
          <button
            type="button"
            className="aip-more-btn"
            aria-label="更多"
            title="更多"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <svg viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path
                d="M0 184.32h153.6v-102.4H0v102.4z m307.2-102.4v102.4h716.8v-102.4H307.2z m-307.2 460.8h153.6v-102.4H0v102.4z m307.2 0h716.8v-102.4H307.2v102.4z m-307.2 358.4h153.6v-102.4H0v102.4z m307.2 0h716.8v-102.4H307.2v102.4z"
                fill="currentColor"
              />
            </svg>
          </button>
          {moreOpen ? (
            <div className="aip-more-menu" role="menu" aria-label="更多操作">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className={`aip-more-item${route === item.id ? " active" : ""}`}
                  onClick={() => {
                    setMoreOpen(false);
                    onNavigate(item.id);
                  }}
                >
                  <span className="ico" aria-hidden="true">
                    {ICONS[item.id]}
                  </span>
                  {item.label}
                </button>
              ))}
              <div className="aip-more-sep" role="separator" />
              <div className="aip-more-update">
                <UpdateButton />
              </div>
            </div>
          ) : null}
        </div>
      </aside>
      <main className="aip-main">{children}</main>
      {overlay}
    </div>
  );
}
