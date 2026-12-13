/** The plugin's own icon, inlined as-is: original colors, no theme recoloring. */
export function PluginIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect x="4" y="10" width="56" height="36" rx="6" fill="#2563eb" />
      <rect x="10" y="16" width="20" height="4" rx="2" fill="#fff" opacity=".95" />
      <rect x="10" y="24" width="30" height="3" rx="1.5" fill="#fff" opacity=".7" />
      <rect x="10" y="30" width="24" height="3" rx="1.5" fill="#fff" opacity=".7" />
      <path d="M32 46v8M24 54h16" stroke="#2563eb" strokeWidth="4" strokeLinecap="round" />
      <circle cx="46" cy="20" r="6" fill="#f59e0b" />
    </svg>
  );
}