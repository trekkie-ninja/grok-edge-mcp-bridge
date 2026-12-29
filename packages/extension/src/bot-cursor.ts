import { setAttachFrameActive } from "./attach-frame.js";

export const BOT_CURSOR_HOST_ID = "grok-edge-mcp-cursor-root";
export const BOT_CURSOR_IDLE_MS = 18000;
export const BOT_CURSOR_IDLE_MIN_MS = 5000;
export const BOT_CURSOR_IDLE_MAX_MS = 60000;
export const BOT_CURSOR_GLIDE_MS = 720;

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
  motion?: BotCursorMotion | string | null;
  idleMs?: number | null;
}

export interface CursorPoint {
  x: number;
  y: number;
}

const GROK_ICON_SVG = `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="M115.612 0h280.776C459.975 0 512 52.026 512 115.612v278.416c0 63.587-52.025 115.613-115.612 115.613H115.612C52.026 509.641 0 457.615 0 394.028V115.612C0 52.026 52.026 0 115.612 0z"/><path fill="#fff" d="M213.235 306.019l178.976-180.002v.169l51.695-51.763c-.924 1.32-1.86 2.605-2.785 3.89-39.281 54.164-58.46 80.649-43.07 146.922l-.09-.101c10.61 45.11-.744 95.137-37.398 131.836-46.216 46.306-120.167 56.611-181.063 14.928l42.462-19.675c38.863 15.278 81.392 8.57 111.947-22.03 30.566-30.6 37.432-75.159 22.065-112.252-2.92-7.025-11.67-8.795-17.792-4.263l-124.947 92.341zm-25.786 22.437l-.033.034L68.094 435.217c7.565-10.429 16.957-20.294 26.327-30.149 26.428-27.803 52.653-55.359 36.654-94.302-21.422-52.112-8.952-113.177 30.724-152.898 41.243-41.254 101.98-51.661 152.706-30.758 11.23 4.172 21.016 10.114 28.638 15.639l-42.359 19.584c-39.44-16.563-84.629-5.299-112.207 22.313-37.298 37.308-44.84 102.003-1.128 143.81z"/></svg>`;

const POINTER_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 2.6 19.4 13l-6.1 1.4 3.3 7.2-2.7 1.2-3.3-7.3L4.2 20.2z" fill="#ffffff" stroke="#042f2e" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

const SIZE_PX: Record<BotCursorSize, number> = {
  small: 36,
  medium: 52,
  large: 68,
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
  ring: HTMLElement;
  ripple: HTMLElement;
  glow: HTMLElement;
  banner: HTMLElement;
  scan: HTMLElement;
  typing: HTMLElement;
}

let lastPoint: CursorPoint | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let currentDom: CursorDom | undefined;
let currentSize: BotCursorSize = "large";

function overlayCss(reduced: boolean, size: BotCursorSize): string {
  const px = SIZE_PX[size];
  const glide = reduced ? "none" : `transform ${BOT_CURSOR_GLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease`;
  return `
    :host { all: initial; }
    .stage {
      position: fixed;
      inset: 0;
      pointer-events: none;
      user-select: none;
      z-index: 2147483647;
    }
    .glow {
      position: fixed;
      inset: 0;
      pointer-events: none;
      box-shadow: inset 0 0 0 4px rgba(45, 212, 191, 0.95), inset 0 0 28px rgba(20, 184, 166, 0.55);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 180ms ease"};
    }
    .glow.active { opacity: 1; }
    .banner {
      position: fixed;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.92);
      color: #f8fafc;
      font: 600 15px/1.2 "Segoe UI", sans-serif;
      border: 2px solid #5eead4;
      box-shadow: 0 0 0 4px rgba(45, 212, 191, 0.28), 0 10px 28px rgba(0,0,0,.45);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 180ms ease"};
      pointer-events: none;
    }
    .banner.active { opacity: 1; }
    .banner svg { width: 20px; height: 20px; border-radius: 5px; display: block; }
    .scan {
      position: fixed;
      left: 0;
      right: 0;
      height: 4px;
      background: linear-gradient(90deg, transparent, #5eead4, #ffffff, #5eead4, transparent);
      box-shadow: 0 0 16px 4px rgba(45, 212, 191, 0.85);
      opacity: 0;
      pointer-events: none;
    }
    .scan.play {
      animation: ${reduced ? "none" : "grok-scan 900ms ease-in-out"};
    }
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
      gap: 10px;
      transform: translate3d(0, 0, 0);
      transition: ${glide};
      opacity: 1;
      filter: drop-shadow(0 0 2px #ffffff) drop-shadow(0 0 10px #2dd4bf) drop-shadow(0 8px 18px rgba(0,0,0,.55));
    }
    .cursor.idle { opacity: 0; }
    .cursor.press .pointer { transform: scale(0.86); }
    .pointer {
      width: ${px}px;
      height: ${px}px;
      transition: ${reduced ? "none" : "transform 120ms ease"};
    }
    .pointer svg { display: block; width: ${px}px; height: ${px}px; }
    .pill {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: ${Math.round(px * 0.45)}px;
      padding: 7px 12px 7px 7px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.94);
      color: #f8fafc;
      font: 700 ${size === "small" ? 13 : 16}px/1.2 "Segoe UI", sans-serif;
      border: 2px solid #5eead4;
      box-shadow: 0 0 0 3px rgba(45, 212, 191, 0.35), 0 10px 24px rgba(0,0,0,.4);
    }
    .pill svg { width: 20px; height: 20px; border-radius: 5px; display: block; }
    .label { white-space: nowrap; }
    .ring {
      border: 3px solid #5eead4;
      border-radius: 10px;
      box-shadow: 0 0 0 5px rgba(45, 212, 191, 0.28), 0 0 18px rgba(45, 212, 191, 0.7);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 140ms ease"};
    }
    .ring.visible { opacity: 1; }
    .ripple {
      width: 28px;
      height: 28px;
      margin: -14px 0 0 -14px;
      border-radius: 999px;
      border: 3px solid #ffffff;
      box-shadow: 0 0 0 3px #14b8a6, 0 0 18px #2dd4bf;
      opacity: 0;
    }
    .ripple.play {
      animation: ${reduced ? "none" : "grok-ripple 520ms ease-out"};
    }
    .typing {
      display: none;
      gap: 5px;
      padding: 6px 8px;
      border-radius: 999px;
      background: rgba(2, 6, 23, 0.92);
      border: 2px solid #5eead4;
    }
    .typing.active { display: flex; }
    .typing i {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: #5eead4;
      animation: ${reduced ? "none" : "grok-type 700ms ease-in-out infinite"};
    }
    .typing i:nth-child(2) { animation-delay: 120ms; }
    .typing i:nth-child(3) { animation-delay: 240ms; }
    @keyframes grok-ripple {
      0% { transform: scale(0.4); opacity: 1; }
      100% { transform: scale(3.2); opacity: 0; }
    }
    @keyframes grok-scan {
      0% { top: 8%; opacity: 0; }
      15% { opacity: 1; }
      100% { top: 88%; opacity: 0; }
    }
    @keyframes grok-type {
      0%, 100% { transform: translateY(0); opacity: 0.45; }
      50% { transform: translateY(-4px); opacity: 1; }
    }
  `;
}

function ensureOverlay(size: BotCursorSize): CursorDom {
  const existing = document.getElementById(BOT_CURSOR_HOST_ID);
  if (existing && currentDom?.host === existing && currentSize === size) {
    return currentDom;
  }
  existing?.remove();
  currentSize = size;

  const host = document.createElement("div");
  host.id = BOT_CURSOR_HOST_ID;
  host.setAttribute("aria-hidden", "true");
  host.style.setProperty("pointer-events", "none", "important");
  host.style.setProperty("user-select", "none", "important");
  host.style.setProperty("position", "fixed", "important");
  host.style.setProperty("inset", "0", "important");
  host.style.setProperty("z-index", "2147483647", "important");

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = overlayCss(prefersReducedMotion(), size);
  const stage = document.createElement("div");
  stage.className = "stage";

  const glow = document.createElement("div");
  glow.className = "glow";
  const banner = document.createElement("div");
  banner.className = "banner";
  banner.innerHTML = `${GROK_ICON_SVG}<span class="banner-label">Grok is driving this tab</span>`;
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
  cursor.innerHTML = `<div class="pointer">${POINTER_SVG}</div><div class="pill">${GROK_ICON_SVG}<span class="label">Reading</span></div>`;

  stage.append(glow, banner, scan, ring, ripple, typing, cursor);
  shadow.append(style, stage);
  document.documentElement.appendChild(host);

  currentDom = {
    host,
    stage,
    cursor,
    label: cursor.querySelector(".label") as HTMLElement,
    ring,
    ripple,
    glow,
    banner,
    scan,
    typing,
  };
  return currentDom;
}

function setPoint(dom: CursorDom, point: CursorPoint): void {
  lastPoint = point;
  dom.cursor.style.transform = `translate3d(${Math.round(point.x)}px, ${Math.round(point.y)}px, 0)`;
}

function highlightTarget(dom: CursorDom, element: Element | null): void {
  if (!element) {
    dom.ring.classList.remove("visible");
    return;
  }
  const rect = element.getBoundingClientRect();
  dom.ring.style.left = `${rect.left - 6}px`;
  dom.ring.style.top = `${rect.top - 6}px`;
  dom.ring.style.width = `${Math.max(rect.width + 12, 16)}px`;
  dom.ring.style.height = `${Math.max(rect.height + 12, 16)}px`;
  dom.ring.classList.add("visible");
}

function setActiveChrome(dom: CursorDom, label: string, active: boolean): void {
  const bannerLabel = dom.banner.querySelector(".banner-label");
  if (bannerLabel) {
    bannerLabel.textContent = `Grok is driving this tab · ${label}`;
  }
  dom.glow.classList.toggle("active", active);
  dom.banner.classList.toggle("active", active);
}

function enterWatching(dom: CursorDom): void {
  dom.label.textContent = "Watching";
  dom.typing.classList.remove("active");
  dom.cursor.classList.remove("press");
  setActiveChrome(dom, "Watching", true);
}

function scheduleIdle(dom: CursorDom, idleMs: number): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
  }
  idleTimer = setTimeout(() => {
    dom.cursor.classList.add("idle");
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
  const dom = ensureOverlay(size);
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  const target = resolveCursorTarget(options.ref, options.selector);
  const motion = (options.motion as BotCursorMotion | undefined) ?? (options.click ? "click" : "glide");
  const point = target ? elementCenter(target) : (lastPoint ?? pageLevelPoint());
  const reduced = prefersReducedMotion();

  dom.label.textContent = options.label;
  dom.cursor.classList.remove("idle", "press");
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

  setPoint(dom, point);
  if (!reduced) {
    await wait(BOT_CURSOR_GLIDE_MS);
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
    dom.ripple.style.left = `${point.x}px`;
    dom.ripple.style.top = `${point.y}px`;
    dom.ripple.classList.remove("play");
    void dom.ripple.offsetWidth;
    if (!reduced) {
      dom.ripple.classList.add("play");
    }
    await wait(reduced ? 0 : 180);
    dom.cursor.classList.remove("press");
  }

  if (motion === "type") {
    dom.typing.style.left = `${point.x + 28}px`;
    dom.typing.style.top = `${point.y + 28}px`;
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
