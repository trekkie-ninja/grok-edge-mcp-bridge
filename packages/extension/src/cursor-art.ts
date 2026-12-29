export type BotCursorStyle =
  | "classic-dark"
  | "classic-light"
  | "minimal-dot"
  | "starship"
  | "falcon-booster"
  | "cybertruck"
  | "gork";

export interface CursorStyleInfo {
  id: BotCursorStyle;
  label: string;
  hotspot: { x: number; y: number };
}

export const CURSOR_STYLES: CursorStyleInfo[] = [
  { id: "classic-dark", label: "Classic dark", hotspot: { x: 0.16, y: 0.1 } },
  { id: "classic-light", label: "Classic light", hotspot: { x: 0.16, y: 0.1 } },
  { id: "minimal-dot", label: "Minimal dot", hotspot: { x: 0.5, y: 0.5 } },
  { id: "starship", label: "Starship", hotspot: { x: 0.17, y: 0.14 } },
  { id: "falcon-booster", label: "Falcon booster", hotspot: { x: 0.5, y: 0.92 } },
  { id: "cybertruck", label: "Cybertruck", hotspot: { x: 0.08, y: 0.48 } },
  { id: "gork", label: "Gork", hotspot: { x: 0.12, y: 0.12 } },
];

export function normalizeCursorStyle(value: unknown): BotCursorStyle {
  return CURSOR_STYLES.some((style) => style.id === value) ? (value as BotCursorStyle) : "classic-dark";
}

export function cursorStyleInfo(style: BotCursorStyle): CursorStyleInfo {
  return CURSOR_STYLES.find((entry) => entry.id === style) ?? CURSOR_STYLES[0]!;
}

function classicArrow(fill: string, stroke: string): string {
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5.2 3.1v21.2l5.4-5 3.6 8.6 3.5-1.5-3.7-8.5h9.3L5.2 3.1z" fill="${fill}" stroke="${stroke}" stroke-width="1.35" stroke-linejoin="round"/></svg>`;
}

const STARSHIP_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <g class="flame">
    <path d="M42 44c8 1 14 7 16 15-8 0-14-2-19 1 1-6 2-11 3-16z" fill="#f97316"/>
    <path d="M44 46c5 2 8 6 9 11-5 0-8-1-12 1 1-4 2-8 3-12z" fill="#fde68a"/>
  </g>
  <path d="M10 8c2 6 6 12 12 18l18 18 10 8-9 2-8-5-16-16C12 27 9 18 10 8z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M13 12c3 5 7 10 12 15l14 14-6 1-14-14c-4-5-6-10-6-16z" fill="#f8fafc"/>
  <path d="M34 40l10 4-3 8-9-5z" fill="#64748b" stroke="#0f172a" stroke-width="1.1"/>
  <path d="M24 28l8 8" stroke="#0f766e" stroke-width="1.6" stroke-linecap="round"/>
  <circle cx="18" cy="16" r="2" fill="#0f766e"/>
</svg>`;

const FALCON_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <g class="flame">
    <path d="M26 46c1 6 3 11 6 15 3-4 5-9 6-15-4 1-8 1-12 0z" fill="#f97316"/>
    <path d="M29 47c.8 4 1.8 7 3 10 1.2-3 2.2-6 3-10-1.8.8-4.2.8-6 0z" fill="#fde68a"/>
  </g>
  <path class="leg leg-left" d="M24 38v20" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
  <path class="leg leg-right" d="M40 38v20" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
  <path d="M24 4h16l5 10v28H19V14L24 4z" fill="#64748b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M27 6h10l3 8H24l3-8z" fill="#e2e8f0"/>
  <rect x="25" y="20" width="14" height="4" rx="1" fill="#0f766e"/>
  <path d="M19 36h26v6H19z" fill="#334155"/>
</svg>`;

const CYBERTRUCK_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <path d="M3 32 18 12h34l9 14v16H10L3 36V32z" fill="#94a3b8" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M18 12 34 32H8L18 12z" fill="#e2e8f0"/>
  <path d="M34 32h18l6 10H34V32z" fill="#64748b"/>
  <path class="lightbar" d="M8 30h20" stroke="#14b8a6" stroke-width="3" stroke-linecap="round"/>
  <circle cx="20" cy="44" r="4" fill="#0f172a" stroke="#f8fafc" stroke-width="1.2"/>
  <circle cx="48" cy="44" r="4" fill="#0f172a" stroke="#f8fafc" stroke-width="1.2"/>
</svg>`;

const GORK_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <path d="M6 6 22 26" stroke="#0f766e" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M6 6h10" stroke="#0f766e" stroke-width="3.4" stroke-linecap="round"/>
  <circle cx="36" cy="36" r="22" fill="#fff7ed" stroke="#134e4a" stroke-width="1.8"/>
  <path d="M22 22c4-4 9-3 12 1" stroke="#134e4a" stroke-width="1.7" stroke-linecap="round" fill="none"/>
  <g class="eyes">
    <ellipse class="eye eye-left" cx="28" cy="34" rx="5.2" ry="6.4" fill="#134e4a"/>
    <ellipse class="eye eye-right" cx="45" cy="37" rx="3.4" ry="2.8" fill="#134e4a"/>
    <circle cx="29.6" cy="32.2" r="1.5" fill="#fff7ed"/>
  </g>
  <path d="M26 48c5 5 14 4 18-2" stroke="#0f766e" stroke-width="2" stroke-linecap="round" fill="none"/>
  <circle cx="50" cy="45" r="1.6" fill="#fb7185"/>
</svg>`;

export function cursorMarkup(style: BotCursorStyle): string {
  switch (style) {
    case "classic-light":
      return classicArrow("#ffffff", "#111827");
    case "minimal-dot":
      return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="7" fill="#0f766e" stroke="#ffffff" stroke-width="2"/><circle cx="16" cy="16" r="2.2" fill="#ecfeff"/></svg>`;
    case "starship":
      return STARSHIP_SVG;
    case "falcon-booster":
      return FALCON_SVG;
    case "cybertruck":
      return CYBERTRUCK_SVG;
    case "gork":
      return GORK_SVG;
    default:
      return classicArrow("#111827", "#ffffff");
  }
}
