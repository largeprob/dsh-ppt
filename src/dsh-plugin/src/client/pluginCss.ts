const REGISTRY_KEY = "__dsh_ppt_css__";

interface CssRegistry {
  styles: Map<string, string>;
  mount: () => void;
}

function registry(): CssRegistry {
  const global = window as unknown as Record<string, CssRegistry | undefined>;
  let entry = global[REGISTRY_KEY];
  if (!entry) {
    const styles = new Map<string, string>();
    const mount = () => {
      for (const [id, css] of styles) {
        const existing = document.querySelector(`style[data-dsh-ppt-css="${id}"]`);
        if (existing) continue;
        const style = document.createElement("style");
        style.dataset.dshPptCss = id;
        style.textContent = css;
        document.head.append(style);
      }
    };
    entry = { styles, mount };
    global[REGISTRY_KEY] = entry;
  }
  return entry;
}

/** Registers a stylesheet once; remounting after host rerenders is idempotent. */
export function registerPluginCss(id: string, css: string): void {
  const entry = registry();
  entry.styles.set(id, css);
  entry.mount();
}

export function remountPluginCss(): () => void {
  registry().mount();
  return () => undefined;
}
