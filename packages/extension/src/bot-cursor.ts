import { setAttachFrameActive } from "./attach-frame.js";
import {
  cursorMarkup,
  cursorStyleInfo,
  normalizeCursorStyle,
  type BotCursorStyle,
} from "./cursor-art.js";

export type { BotCursorStyle };
export { normalizeCursorStyle };

export const BOT_CURSOR_HOST_ID = "grok-edge-mcp-cursor-root";
export const BOT_CURSOR_IDLE_MS = 18000;
export const BOT_CURSOR_IDLE_MIN_MS = 5000;
export const BOT_CURSOR_IDLE_MAX_MS = 60000;
export const BOT_CURSOR_GLIDE_MS = 640;

export type BotCursorSize = "small" | "medium" | "large";

export type BotCursorAction =
  | "Reading"
  | "Snapshot"
  | "Clicking"
  | "Typing"
  | "Selecting"
  | "Scrolling"
  | "Pressing key"
  | "Waiting"
  | "Navigating"
  | "Watching";

export type BotCursorMotion = "glide" | "scan" | "click" | "type" | "scroll";

export interface BotCursorShowOptions {
  label: BotCursorAction | string;
  ref?: string | null;
  selector?: string | null;
  click?: boolean | null;
  size?: BotCursorSize | string | null;
  style?: BotCursorStyle | string | null;
  motion?: BotCursorMotion | string | null;
  idleMs?: number | null;
}

export interface CursorPoint {
  x: number;
  y: number;
}

const SIZE_PX: Record<BotCursorSize, number> = {
  small: 32,
  medium: 44,
  large: 64,
};

export function normalizeCursorSize(value: unknown): BotCursorSize {
  return value === "small" || value === "medium" || value === "large" ? value : "large";
}

export function normalizeIdleMs(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return BOT_CURSOR_IDLE_MS;
  }
  return Math.min(BOT_CURSOR_IDLE_MAX_MS, Math.max(BOT_CURSOR_IDLE_MIN_MS, Math.round(parsed)));
}

export function actionLabelForTool(tool: string): BotCursorAction {
  switch (tool) {
    case "get_page_snapshot":
      return "Snapshot";
    case "click":
      return "Clicking";
    case "type_text":
      return "Typing";
    case "select_option":
      return "Selecting";
    case "scroll":
      return "Scrolling";
    case "press_key":
      return "Pressing key";
    case "wait_for":
      return "Waiting";
    case "navigate_tab":
      return "Navigating";
    default:
      return "Reading";
  }
}

export function motionForTool(tool: string): BotCursorMotion {
  switch (tool) {
    case "click":
      return "click";
    case "type_text":
      return "type";
    case "scroll":
      return "scroll";
    case "get_page_text":
    case "get_page_snapshot":
    case "screenshot_tab":
    case "get_console_errors":
    case "get_tab_info":
      return "scan";
    default:
      return "glide";
  }
}

export function prefersReducedMotion(view: Window = window): boolean {
  return Boolean(view.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

export function elementCenter(element: Element): CursorPoint {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

export function pageLevelPoint(view: Window = window): CursorPoint {
  return {
    x: Math.round(view.innerWidth * 0.28),
    y: Math.round(view.innerHeight * 0.32),
  };
}

export function cursorHotspot(style: BotCursorStyle, size: BotCursorSize): CursorPoint {
  const px = SIZE_PX[size];
  const spot = cursorStyleInfo(style).hotspot;
  return { x: Math.round(px * spot.x), y: Math.round(px * spot.y) };
}

function resolveCursorTarget(ref?: string | null, selector?: string | null): Element | null {
  if (ref) {
    const byRef = document.querySelector(`[data-grok-mcp-ref="${CSS.escape(ref)}"]`);
    if (byRef) {
      return byRef;
    }
  }
  if (selector) {
    try {
      return document.querySelector(selector);
    } catch {
      return null;
    }
  }
  return null;
}

interface CursorDom {
  host: HTMLElement;
  stage: HTMLElement;
  cursor: HTMLElement;
  label: HTMLElement;
  pill: HTMLElement;
  ring: HTMLElement;
  ripple: HTMLElement;
  banner: HTMLElement;
  scan: HTMLElement;
  typing: HTMLElement;
}

let lastPoint: CursorPoint | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let currentDom: CursorDom | undefined;
let currentSize: BotCursorSize = "large";
let currentStyle: BotCursorStyle = "classic-dark";

function overlayCss(reduced: boolean, size: BotCursorSize): string {
  const px = SIZE_PX[size];
  const glide = reduced ? "none" : `transform ${BOT_CURSOR_GLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease`;
  return `
    :host { all: initial; }
    .stage {
      position: fixed;
      inset: 0;
      pointer-events: none;
      user-select: none;
      z-index: 2147483647;
    }
    .banner {
      position: fixed;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.92);
      color: #f8fafc;
      font: 600 13px/1.2 "Segoe UI", sans-serif;
      border: 1px solid #5eead4;
      box-shadow: 0 8px 20px rgba(0,0,0,.28);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 180ms ease"};
      pointer-events: none;
    }
    .banner.active { opacity: 1; }
    .scan {
      position: fixed;
      left: 0;
      right: 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, #5eead4, transparent);
      opacity: 0;
      pointer-events: none;
    }
    .scan.play { animation: ${reduced ? "none" : "grok-scan 800ms ease-in-out"}; }
    .cursor, .ring, .ripple, .typing {
      position: fixed;
      pointer-events: none;
      user-select: none;
    }
    .cursor {
      left: 0;
      top: 0;
      display: flex;
      align-items: flex-start;
      gap: 6px;
      transform: translate3d(0, 0, 0);
      transition: ${glide};
      opacity: 1;
      filter: drop-shadow(0 1px 1px rgba(15, 23, 42, 0.35)) drop-shadow(0 4px 8px rgba(15, 23, 42, 0.22));
    }
    .cursor.idle { opacity: 0; }
    .cursor.press .pointer { transform: scale(0.94); }
    .pointer {
      width: ${px}px;
      height: ${px}px;
      transform-origin: 20% 15%;
      transition: ${reduced ? "none" : "transform 120ms ease"};
    }
    .pointer svg { display: block; width: ${px}px; height: ${px}px; overflow: visible; }
    .flame { opacity: 0; }
    .cursor.gliding .flame { opacity: ${reduced ? 0 : 1}; }
    .cursor.settle .pointer { animation: ${reduced ? "none" : "starship-settle 420ms ease"}; }
    .leg { transform-box: fill-box; transform-origin: top center; transition: ${reduced ? "none" : "transform 280ms ease"}; }
    .cursor.landed .leg-left { transform: rotate(-38deg); }
    .cursor.landed .leg-right { transform: rotate(38deg); }
    .lightbar { filter: drop-shadow(0 0 2px #5eead4); }
    .cursor.reading .eye { animation: ${reduced ? "none" : "gork-wiggle 700ms ease-in-out infinite"}; }
    .cursor.watching .eye { animation: ${reduced ? "none" : "gork-blink 3.2s ease-in-out infinite"}; }
    .pill {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: ${Math.round(px * 0.42)}px;
      padding: 2px 7px 2px 5px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.88);
      color: #f8fafc;
      font: 600 11px/1.2 "Segoe UI", sans-serif;
      border: 1px solid rgba(94, 234, 212, 0.85);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25);
    }
    .pill.live { animation: ${reduced ? "none" : "label-shimmer 2.2s ease-in-out infinite"}; }
    .mark {
      width: 12px;
      height: 12px;
      border-radius: 999px;
      display: grid;
      place-items: center;
      background: #0f766e;
      color: #ecfeff;
      font: 700 8px/1 "Segoe UI", sans-serif;
    }
    .label { white-space: nowrap; }
    .ring {
      border: 1.5px solid rgba(15, 118, 110, 0.9);
      border-radius: 6px;
      box-shadow: 0 0 0 1px rgba(255,255,255,0.55);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 140ms ease"};
    }
    .ring.visible { opacity: 1; }
    .ripple {
      width: 16px;
      height: 16px;
      margin: -8px 0 0 -8px;
      border-radius: 999px;
      border: 1.5px solid #5eead4;
      opacity: 0;
    }
    .ripple.play { animation: ${reduced ? "none" : "grok-ripple 380ms ease-out"}; }
    .typing {
      display: none;
      gap: 4px;
      padding: 4px 6px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(94, 234, 212, 0.85);
    }
    .typing.active { display: flex; }
    .typing i {
      width: 4px;
      height: 4px;
      border-radius: 999px;
      background: #5eead4;
      animation: ${reduced ? "none" : "grok-type 700ms ease-in-out infinite"};
    }
    .typing i:nth-child(2) { animation-delay: 120ms; }
    .typing i:nth-child(3) { animation-delay: 240ms; }
    @keyframes grok-ripple {
      0% { transform: scale(0.5); opacity: 0.9; }
      100% { transform: scale(2.1); opacity: 0; }
    }
    @keyframes grok-scan {
      0% { top: 10%; opacity: 0; }
      20% { opacity: 0.8; }
      100% { top: 86%; opacity: 0; }
    }
    @keyframes grok-type {
      0%, 100% { transform: translateY(0); opacity: 0.45; }
      50% { transform: translateY(-2px); opacity: 1; }
    }
    @keyframes label-shimmer {
      0%, 100% { border-color: rgba(94, 234, 212, 0.55); }
      50% { border-color: rgba(94, 234, 212, 1); }
    }
    @keyframes starship-settle {
      0% { transform: rotate(-14deg); }
      55% { transform: rotate(5deg); }
      100% { transform: rotate(0deg); }
    }
    @keyframes gork-wiggle {
      0%, 100% { transform: translateX(0); }
      50% { transform: translateX(1.4px); }
    }
    @keyframes gork-blink {
      0%, 88%, 100% { transform: scaleY(1); }
      92% { transform: scaleY(0.12); }
    }
  `;
}

function ensureOverlay(size: BotCursorSize, style: BotCursorStyle): CursorDom {
  const existing = document.getElementById(BOT_CURSOR_HOST_ID);
  if (existing && currentDom?.host === existing && currentSize === size && currentStyle === style) {
    return currentDom;
  }
  existing?.remove();
  currentSize = size;
  currentStyle = style;

  const host = document.createElement("div");
  host.id = BOT_CURSOR_HOST_ID;
  host.setAttribute("aria-hidden", "true");
  host.style.setProperty("pointer-events", "none", "important");
  host.style.setProperty("user-select", "none", "important");
  host.style.setProperty("position", "fixed", "important");
  host.style.setProperty("inset", "0", "important");
  host.style.setProperty("z-index", "2147483647", "important");

  const shadow = host.attachShadow({ mode: "open" });
  const styleEl = document.createElement("style");
  styleEl.textContent = overlayCss(prefersReducedMotion(), size);
  const stage = document.createElement("div");
  stage.className = "stage";

  const banner = document.createElement("div");
  banner.className = "banner";
  banner.innerHTML = `<span class="banner-label">Grok is driving this tab</span>`;
  const scan = document.createElement("div");
  scan.className = "scan";
  const ring = document.createElement("div");
  ring.className = "ring";
  const ripple = document.createElement("div");
  ripple.className = "ripple";
  const typing = document.createElement("div");
  typing.className = "typing";
  typing.innerHTML = "<i></i><i></i><i></i>";
  const cursor = document.createElement("div");
  cursor.className = "cursor idle";
  cursor.dataset.style = style;
  cursor.innerHTML = `<div class="pointer">${cursorMarkup(style)}</div><div class="pill"><span class="mark">G</span><span class="label">Reading</span></div>`;

  stage.append(banner, scan, ring, ripple, typing, cursor);
  shadow.append(styleEl, stage);
  document.documentElement.appendChild(host);

  currentDom = {
    host,
    stage,
    cursor,
    label: cursor.querySelector(".label") as HTMLElement,
    pill: cursor.querySelector(".pill") as HTMLElement,
    ring,
    ripple,
    banner,
    scan,
    typing,
  };
  return currentDom;
}

function setPoint(dom: CursorDom, point: CursorPoint): void {
  lastPoint = point;
  const hotspot = cursorHotspot(currentStyle, currentSize);
  dom.cursor.style.transform = `translate3d(${Math.round(point.x - hotspot.x)}px, ${Math.round(point.y - hotspot.y)}px, 0)`;
}

function highlightTarget(dom: CursorDom, element: Element | null): void {
  if (!element) {
    dom.ring.classList.remove("visible");
    return;
  }
  const rect = element.getBoundingClientRect();
  dom.ring.style.left = `${rect.left - 4}px`;
  dom.ring.style.top = `${rect.top - 4}px`;
  dom.ring.style.width = `${Math.max(rect.width + 8, 12)}px`;
  dom.ring.style.height = `${Math.max(rect.height + 8, 12)}px`;
  dom.ring.classList.add("visible");
}

function setActiveChrome(dom: CursorDom, label: string, active: boolean): void {
  const bannerLabel = dom.banner.querySelector(".banner-label");
  if (bannerLabel) {
    bannerLabel.textContent = active ? `Grok is driving this tab · ${label}` : "Grok is driving this tab";
  }
  dom.banner.classList.toggle("active", active);
  dom.pill.classList.toggle("live", active && (label === "Reading" || label === "Watching"));
}

function setCursorMood(dom: CursorDom, mood: "reading" | "watching" | "idle"): void {
  dom.cursor.classList.toggle("reading", mood === "reading");
  dom.cursor.classList.toggle("watching", mood === "watching");
}

function enterWatching(dom: CursorDom): void {
  dom.label.textContent = "Watching";
  dom.typing.classList.remove("active");
  dom.cursor.classList.remove("press", "gliding");
  setCursorMood(dom, "watching");
  setActiveChrome(dom, "Watching", true);
}

function scheduleIdle(dom: CursorDom, idleMs: number): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
  }
  idleTimer = setTimeout(() => {
    dom.cursor.classList.add("idle");
    dom.cursor.classList.remove("landed", "settle", "reading", "watching");
    dom.ring.classList.remove("visible");
    dom.typing.classList.remove("active");
    setActiveChrome(dom, "", false);
    setAttachFrameActive(false);
  }, idleMs);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function startPoint(view: Window = window): CursorPoint {
  return lastPoint ?? { x: Math.round(view.innerWidth * 0.12), y: Math.round(view.innerHeight * 0.18) };
}

export async function showBotCursor(options: BotCursorShowOptions): Promise<CursorPoint> {
  const size = normalizeCursorSize(options.size);
  const style = normalizeCursorStyle(options.style);
  const dom = ensureOverlay(size, style);
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  const target = resolveCursorTarget(options.ref, options.selector);
  const motion = (options.motion as BotCursorMotion | undefined) ?? (options.click ? "click" : "glide");
  const point = target ? elementCenter(target) : (lastPoint ?? pageLevelPoint());
  const reduced = prefersReducedMotion();

  dom.label.textContent = options.label;
  dom.cursor.classList.remove("idle", "press", "settle", "landed");
  setCursorMood(dom, options.label === "Reading" ? "reading" : "idle");
  highlightTarget(dom, target);
  setActiveChrome(dom, options.label, true);
  setAttachFrameActive(true);
  dom.typing.classList.toggle("active", motion === "type");

  const from = startPoint();
  if (!lastPoint) {
    dom.cursor.style.transition = "none";
    setPoint(dom, from);
    void dom.cursor.offsetWidth;
    dom.cursor.style.transition = "";
  }

  dom.cursor.classList.add("gliding");
  const approach = style === "falcon-booster" && !reduced ? { x: point.x, y: Math.max(12, point.y - 72) } : point;
  if (style === "falcon-booster" && !reduced) {
    setPoint(dom, approach);
    await wait(BOT_CURSOR_GLIDE_MS * 0.55);
  }
  setPoint(dom, point);
  if (!reduced) {
    await wait(BOT_CURSOR_GLIDE_MS);
  }
  dom.cursor.classList.remove("gliding");

  if (style === "starship" && !reduced) {
    dom.cursor.classList.add("settle");
    await wait(420);
    dom.cursor.classList.remove("settle");
  }

  if (motion === "scan" && !reduced) {
    dom.scan.classList.remove("play");
    void dom.scan.offsetWidth;
    dom.scan.classList.add("play");
    const sweep = {
      x: Math.round(window.innerWidth * 0.72),
      y: Math.round(window.innerHeight * 0.62),
    };
    setPoint(dom, target ? point : sweep);
    await wait(700);
    if (!target) {
      setPoint(dom, point);
    }
  }

  if (options.click || motion === "click") {
    dom.cursor.classList.add("press");
    if (style === "falcon-booster") {
      dom.cursor.classList.add("landed");
    }
    dom.ripple.style.left = `${point.x}px`;
    dom.ripple.style.top = `${point.y}px`;
    dom.ripple.classList.remove("play");
    void dom.ripple.offsetWidth;
    if (!reduced) {
      dom.ripple.classList.add("play");
    }
    await wait(reduced ? 0 : 160);
    dom.cursor.classList.remove("press");
  }

  if (motion === "type") {
    dom.typing.style.left = `${point.x + 18}px`;
    dom.typing.style.top = `${point.y + 18}px`;
    await wait(reduced ? 0 : 500);
  }

  enterWatching(dom);
  scheduleIdle(dom, normalizeIdleMs(options.idleMs));
  return point;
}

export function hideBotCursor(): void {
  if (!currentDom) {
    return;
  }
  currentDom.cursor.classList.add("idle");
  currentDom.ring.classList.remove("visible");
  currentDom.typing.classList.remove("active");
  setActiveChrome(currentDom, "", false);
  setAttachFrameActive(false);
}

export function removeBotCursor(): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
  document.getElementById(BOT_CURSOR_HOST_ID)?.remove();
  currentDom = undefined;
  lastPoint = undefined;
}

export function getBotCursorHost(): HTMLElement | null {
  return document.getElementById(BOT_CURSOR_HOST_ID);
}
