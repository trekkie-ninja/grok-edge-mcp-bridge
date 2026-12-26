export const BOT_CURSOR_HOST_ID = "grok-edge-mcp-cursor-root";
export const BOT_CURSOR_IDLE_MS = 2000;
export const BOT_CURSOR_GLIDE_MS = 420;

export type BotCursorAction =
  | "Reading"
  | "Snapshot"
  | "Clicking"
  | "Typing"
  | "Selecting"
  | "Scrolling"
  | "Pressing key"
  | "Waiting"
  | "Navigating";

export interface BotCursorShowOptions {
  label: BotCursorAction | string;
  ref?: string | null;
  selector?: string | null;
  click?: boolean | null;
}

export interface CursorPoint {
  x: number;
  y: number;
}

const GROK_ICON_SVG = `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="M115.612 0h280.776C459.975 0 512 52.026 512 115.612v278.416c0 63.587-52.025 115.613-115.612 115.613H115.612C52.026 509.641 0 457.615 0 394.028V115.612C0 52.026 52.026 0 115.612 0z"/><path fill="#fff" d="M213.235 306.019l178.976-180.002v.169l51.695-51.763c-.924 1.32-1.86 2.605-2.785 3.89-39.281 54.164-58.46 80.649-43.07 146.922l-.09-.101c10.61 45.11-.744 95.137-37.398 131.836-46.216 46.306-120.167 56.611-181.063 14.928l42.462-19.675c38.863 15.278 81.392 8.57 111.947-22.03 30.566-30.6 37.432-75.159 22.065-112.252-2.92-7.025-11.67-8.795-17.792-4.263l-124.947 92.341zm-25.786 22.437l-.033.034L68.094 435.217c7.565-10.429 16.957-20.294 26.327-30.149 26.428-27.803 52.653-55.359 36.654-94.302-21.422-52.112-8.952-113.177 30.724-152.898 41.243-41.254 101.98-51.661 152.706-30.758 11.23 4.172 21.016 10.114 28.638 15.639l-42.359 19.584c-39.44-16.563-84.629-5.299-112.207 22.313-37.298 37.308-44.84 102.003-1.128 143.81z"/></svg>`;

const POINTER_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 2.6 19.4 13l-6.1 1.4 3.3 7.2-2.7 1.2-3.3-7.3L4.2 20.2z" fill="#5eead4" stroke="#042f2e" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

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
}

let lastPoint: CursorPoint | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let currentDom: CursorDom | undefined;

function overlayCss(reduced: boolean): string {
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
    .cursor, .ring, .ripple {
      position: fixed;
      pointer-events: none;
      user-select: none;
    }
    .cursor {
      left: 0;
      top: 0;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      transform: translate3d(0, 0, 0);
      transition: ${glide};
      opacity: 1;
      filter: drop-shadow(0 6px 16px rgba(0,0,0,.35));
    }
    .cursor.idle { opacity: 0; }
    .cursor.press .pointer { transform: scale(0.86); }
    .pointer {
      width: 22px;
      height: 22px;
      transition: ${reduced ? "none" : "transform 120ms ease"};
    }
    .pointer svg { display: block; width: 22px; height: 22px; }
    .pill {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
      padding: 4px 9px 4px 5px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.82);
      color: #e5eefc;
      font: 12px/1.3 "Segoe UI", sans-serif;
      border: 1px solid rgba(94, 234, 212, 0.45);
      box-shadow: 0 8px 20px rgba(0,0,0,.28);
      backdrop-filter: blur(10px);
    }
    .pill svg { width: 16px; height: 16px; border-radius: 4px; display: block; }
    .label { white-space: nowrap; }
    .ring {
      border: 2px solid rgba(20, 184, 166, 0.95);
      border-radius: 8px;
      box-shadow: 0 0 0 4px rgba(20, 184, 166, 0.18);
      opacity: 0;
      transition: ${reduced ? "none" : "opacity 140ms ease"};
    }
    .ring.visible { opacity: 1; }
    .ripple {
      width: 18px;
      height: 18px;
      margin: -9px 0 0 -9px;
      border-radius: 999px;
      border: 2px solid #14b8a6;
      opacity: 0;
    }
    .ripple.play {
      animation: ${reduced ? "none" : "grok-ripple 420ms ease-out"};
    }
    @keyframes grok-ripple {
      0% { transform: scale(0.4); opacity: 0.9; }
      100% { transform: scale(2.6); opacity: 0; }
    }
  `;
}

function ensureOverlay(): CursorDom {
  const existing = document.getElementById(BOT_CURSOR_HOST_ID);
  if (existing && currentDom?.host === existing) {
    return currentDom;
  }
  existing?.remove();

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
  style.textContent = overlayCss(prefersReducedMotion());
  const stage = document.createElement("div");
  stage.className = "stage";

  const ring = document.createElement("div");
  ring.className = "ring";
  const ripple = document.createElement("div");
  ripple.className = "ripple";
  const cursor = document.createElement("div");
  cursor.className = "cursor idle";
  cursor.innerHTML = `<div class="pointer">${POINTER_SVG}</div><div class="pill">${GROK_ICON_SVG}<span class="label">Reading</span></div>`;

  stage.append(ring, ripple, cursor);
  shadow.append(style, stage);
  document.documentElement.appendChild(host);

  currentDom = { host, stage, cursor, label: cursor.querySelector(".label") as HTMLElement, ring, ripple };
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
  dom.ring.style.left = `${rect.left - 4}px`;
  dom.ring.style.top = `${rect.top - 4}px`;
  dom.ring.style.width = `${Math.max(rect.width + 8, 12)}px`;
  dom.ring.style.height = `${Math.max(rect.height + 8, 12)}px`;
  dom.ring.classList.add("visible");
}

function scheduleIdle(dom: CursorDom): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
  }
  idleTimer = setTimeout(() => {
    dom.cursor.classList.add("idle");
    dom.ring.classList.remove("visible");
  }, BOT_CURSOR_IDLE_MS);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function showBotCursor(options: BotCursorShowOptions): Promise<CursorPoint> {
  const dom = ensureOverlay();
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  const target = resolveCursorTarget(options.ref, options.selector);
  const point = target ? elementCenter(target) : (lastPoint ?? pageLevelPoint());
  const reduced = prefersReducedMotion();

  dom.label.textContent = options.label;
  dom.cursor.classList.remove("idle", "press");
  highlightTarget(dom, target);

  if (!lastPoint) {
    setPoint(dom, point);
  } else {
    setPoint(dom, point);
    if (!reduced) {
      await wait(BOT_CURSOR_GLIDE_MS);
    }
  }

  if (options.click) {
    dom.cursor.classList.add("press");
    dom.ripple.style.left = `${point.x}px`;
    dom.ripple.style.top = `${point.y}px`;
    dom.ripple.classList.remove("play");
    void dom.ripple.offsetWidth;
    if (!reduced) {
      dom.ripple.classList.add("play");
    }
    await wait(reduced ? 0 : 140);
    dom.cursor.classList.remove("press");
  }

  scheduleIdle(dom);
  return point;
}

export function hideBotCursor(): void {
  if (!currentDom) {
    return;
  }
  currentDom.cursor.classList.add("idle");
  currentDom.ring.classList.remove("visible");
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
