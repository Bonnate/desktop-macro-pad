import type { CSSProperties, ReactElement, SVGProps } from "react";

type IconRenderer = (props: SVGProps<SVGSVGElement>) => ReactElement;

const ICON_RENDERERS: Record<string, IconRenderer> = {
  bolt: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M13 2 6 13h5l-1 9 8-12h-5l1-8Z" fill="currentColor" stroke="none" />
    </svg>
  ),
  browser: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M3.5 8.5h17M7 6.5h.01M10 6.5h.01M13 6.5h.01" />
    </svg>
  ),
  chat: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M5 18.5V7.5a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H10l-5 2Z" />
      <path d="M9 10.5h6M9 13.5h4" />
    </svg>
  ),
  code: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="m9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12" />
    </svg>
  ),
  cursor: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M6 3.5v15l4.5-4.5 2.5 6 2.5-1-2.5-6H18L6 3.5Z" />
    </svg>
  ),
  folder: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M3.5 8.5a2 2 0 0 1 2-2H10l1.5 2H18.5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
    </svg>
  ),
  globe: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.3 2.2 3.5 5.1 3.5 8.5s-1.2 6.3-3.5 8.5M12 3.5C9.7 5.7 8.5 8.6 8.5 12s1.2 6.3 3.5 8.5" />
    </svg>
  ),
  grid: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="4" y="4" width="6" height="6" rx="1.2" />
      <rect x="14" y="4" width="6" height="6" rx="1.2" />
      <rect x="4" y="14" width="6" height="6" rx="1.2" />
      <rect x="14" y="14" width="6" height="6" rx="1.2" />
    </svg>
  ),
  layers: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="m12 4 8 4-8 4-8-4 8-4ZM4 12l8 4 8-4M4 16l8 4 8-4" />
    </svg>
  ),
  link: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M10 14 8.5 15.5a3.2 3.2 0 1 1-4.5-4.5L7.5 7.5A3.2 3.2 0 0 1 12 12M14 10l1.5-1.5a3.2 3.2 0 1 1 4.5 4.5l-3.5 3.5A3.2 3.2 0 0 1 12 12" />
    </svg>
  ),
  monitor: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="3.5" y="4.5" width="17" height="11" rx="2.5" />
      <path d="M9.5 19.5h5M12 15.5v4" />
    </svg>
  ),
  note: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M7 4.5h7l4 4v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2Z" />
      <path d="M14 4.5v4h4M8.5 11h7M8.5 14h7M8.5 17h4.5" />
    </svg>
  ),
  play: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="m8 6 9 6-9 6Z" fill="currentColor" stroke="none" />
    </svg>
  ),
  power: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M12 4.5v7M8.3 7.3a6 6 0 1 0 7.4 0" />
    </svg>
  ),
  rocket: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M14.5 4.5c2.6 1.1 4.9 3.4 6 6-.4 3.1-2 5.9-4.5 8l-4-4c2.1-2.5 4.9-4.1 8-4.5Z" />
      <path d="m12 14-3 3-4-1 1-4 3-3M11 8.5h.01" />
    </svg>
  ),
  server: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="4" y="4.5" width="16" height="5" rx="1.6" />
      <rect x="4" y="14.5" width="16" height="5" rx="1.6" />
      <path d="M8 7h.01M8 17h.01M11 7h2M11 17h2" />
    </svg>
  ),
  restart: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M17.5 8.5H13a5 5 0 1 0 4.2 7.7" />
      <path d="m17.5 4.5 3.5 4-3.5 4" />
    </svg>
  ),
  spark: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6ZM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8ZM5.5 14l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1Z" />
    </svg>
  ),
  stop: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="7" y="7" width="10" height="10" rx="1.8" fill="currentColor" stroke="none" />
    </svg>
  ),
  terminal: (props) => (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="m7.5 10 2.5 2-2.5 2M12.5 15h4" />
    </svg>
  ),
};

export const BUTTON_ICON_IDS = Object.keys(ICON_RENDERERS);

const LEGACY_ICON_MAP: Record<string, string> = {
  APP: "monitor",
  BT: "grid",
  CC: "chat",
  CT: "cursor",
  LB: "layers",
  PL: "play",
};

export function getRandomButtonIconId() {
  return BUTTON_ICON_IDS[Math.floor(Math.random() * BUTTON_ICON_IDS.length)] ?? "grid";
}

export function isCustomButtonIconSource(iconId: string) {
  return iconId.trim().startsWith("data:image/");
}

export function normalizeButtonIconId(iconId: string) {
  if (isCustomButtonIconSource(iconId)) {
    return iconId;
  }

  const legacyIcon = LEGACY_ICON_MAP[iconId.toUpperCase()];
  if (legacyIcon) {
    return legacyIcon;
  }

  return BUTTON_ICON_IDS.includes(iconId) ? iconId : "grid";
}

type ButtonIconProps = {
  iconId: string;
  className?: string;
};

export function ButtonIcon({ iconId, className }: ButtonIconProps) {
  if (isCustomButtonIconSource(iconId)) {
    return (
      <span
        aria-hidden="true"
        className={className ?? "button-icon-image"}
        style={
          {
            "--button-icon-mask": `url("${iconId}")`,
          } as CSSProperties
        }
      />
    );
  }

  const ResolvedIcon = ICON_RENDERERS[normalizeButtonIconId(iconId)] ?? ICON_RENDERERS.grid;
  return <ResolvedIcon className={className ?? "button-icon-svg"} />;
}
