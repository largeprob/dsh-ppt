import { useEffect, useRef } from "react";

export type MenuItem = {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  onPick: () => void;
};

type Props = {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
};

/** Small right-click menu; closes on outside pointerdown, Escape, wheel or scroll. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);

  // Keep the menu inside the viewport.
  const width = 200;
  const height = Math.max(36, items.reduce((sum, item) => sum + (item.separator ? 9 : 32), 8));
  const left = Math.min(x, window.innerWidth - width - 8);
  const top = Math.min(y, window.innerHeight - height - 8);

  return (
    <div className="ctx-menu" ref={ref} style={{ left, top }} role="menu">
      {items.map((item, index) =>
        item.separator ? (
          <span key={index} className="ctx-sep" role="separator" />
        ) : (
          <button
            key={index}
            type="button"
            role="menuitem"
            className="ctx-item"
            data-danger={item.danger ? "true" : undefined}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onPick();
            }}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}