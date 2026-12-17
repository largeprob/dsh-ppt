import type { ReactNode } from "react";

export type IconName =
  | "back"
  | "play"
  | "save"
  | "copy"
  | "trash"
  | "text"
  | "image"
  | "video"
  | "chart"
  | "shape"
  | "layers-up"
  | "layers-down"
  | "pages"
  | "close"
  | "chevron-left"
  | "chevron-right"
  | "help"
  | "warning"
  | "fit"
  | "more"
  | "open";

const PATHS: Record<IconName, ReactNode> = {
  back: <path d="m15 5-7 7 7 7" />,
  play: <path d="M8 5.5v13L18 12 8 5.5Z" fill="currentColor" stroke="none" />,
  save: (
    <>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 4v6h8V4M9 20v-5h6v5" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="m6 7 1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  text: (
    <>
      <path d="M5 6h14M12 6v13" />
      <path d="M9 19h6" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3z" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  shape: (
    <>
      <rect x="4" y="4" width="9" height="9" rx="2" />
      <circle cx="16.5" cy="16.5" r="4" />
    </>
  ),
  "layers-up": (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  "layers-down": (
    <>
      <path d="m3 11 9-5 9 5-9 5-9-5Z" />
      <path d="m3 17 9 5 9-5" />
    </>
  ),
  pages: (
    <>
      <rect x="5" y="3" width="12" height="16" rx="2" />
      <path d="M9 21h9a2 2 0 0 0 2-2V7" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12M18 6 6 18" />
    </>
  ),
  "chevron-left": <path d="m14 6-6 6 6 6" />,
  "chevron-right": <path d="m10 6 6 6-6 6" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 4.3 1.8c-.8.7-1.8 1.2-1.8 2.7M12 17h.01" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  fit: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  open: (
    <>
      <path d="M14 4h6v6M20 4 11 13" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </>
  ),
};

/** Inline, stroke-based product icons; no external icon package or platform-specific glyphs. */
export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
