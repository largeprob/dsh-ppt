/** Renders the generated CSS rules (deduplicated) for the effects currently on screen. */
export function EffectStyles({ rules }: { rules: (string | null | undefined)[] }) {
  const css = Array.from(new Set(rules.filter((rule): rule is string => Boolean(rule)))).join("");
  if (css.length === 0) return null;
  return <style>{css}</style>;
}