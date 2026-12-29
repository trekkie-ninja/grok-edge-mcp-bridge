/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  actionLabelForTool,
  BOT_CURSOR_HOST_ID,
  elementCenter,
  getBotCursorHost,
  pageLevelPoint,
  removeBotCursor,
  showBotCursor,
} from "./bot-cursor.js";

describe("bot cursor overlay", () => {
  afterEach(() => {
    removeBotCursor();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("maps tools to live action labels", () => {
    expect(actionLabelForTool("get_page_text")).toBe("Reading");
    expect(actionLabelForTool("get_page_snapshot")).toBe("Snapshot");
    expect(actionLabelForTool("click")).toBe("Clicking");
    expect(actionLabelForTool("type_text")).toBe("Typing");
    expect(actionLabelForTool("select_option")).toBe("Selecting");
    expect(actionLabelForTool("scroll")).toBe("Scrolling");
    expect(actionLabelForTool("press_key")).toBe("Pressing key");
    expect(actionLabelForTool("wait_for")).toBe("Waiting");
    expect(actionLabelForTool("navigate_tab")).toBe("Navigating");
  });

  it("mounts a non-interactive shadow overlay and moves to the target center", async () => {
    document.body.innerHTML = `<button id="save">Save</button>`;
    const button = document.getElementById("save")!;
    Object.defineProperty(button, "getBoundingClientRect", {
      value: () => ({ left: 40, top: 80, width: 100, height: 20, right: 140, bottom: 100, x: 40, y: 80, toJSON: () => ({}) }),
    });

    const point = await showBotCursor({ label: "Clicking", selector: "#save", click: true });
    const host = getBotCursorHost();
    expect(host).not.toBeNull();
    expect(host?.id).toBe(BOT_CURSOR_HOST_ID);
    expect(host?.getAttribute("aria-hidden")).toBe("true");
    expect(host?.style.pointerEvents).toBe("none");
    expect(host?.style.userSelect).toBe("none");
    expect(host?.shadowRoot).not.toBeNull();
    expect(host?.shadowRoot?.querySelector(".label")?.textContent).toBe("Watching");
    expect(host?.shadowRoot?.querySelector(".pill .mark")?.textContent).toBe("G");
    expect(host?.shadowRoot?.querySelector(".banner")?.classList.contains("active")).toBe(true);
    expect(host?.shadowRoot?.querySelector(".pointer svg")).not.toBeNull();
    expect(host?.shadowRoot?.querySelector(".cursor")?.getAttribute("data-style")).toBe("classic-dark");
    expect(point).toEqual(elementCenter(button));
    expect(host?.shadowRoot?.querySelector(".cursor")?.getAttribute("style")).toContain("translate3d(");
  });

  it("uses a viewport point for page-level actions and removes the overlay on cleanup", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    await showBotCursor({ label: "Snapshot" });
    expect(pageLevelPoint()).toEqual({ x: 280, y: 256 });
    expect(getBotCursorHost()).not.toBeNull();
    removeBotCursor();
    expect(getBotCursorHost()).toBeNull();
    expect(document.getElementById(BOT_CURSOR_HOST_ID)).toBeNull();
  });

  it("respects reduced motion by skipping the glide wait", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: true }),
    });
    const started = Date.now();
    await showBotCursor({ label: "Reading", motion: "scan" });
    await showBotCursor({ label: "Typing", selector: "body", motion: "type" });
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("stays visible in a watching state until the idle timeout", async () => {
    vi.useFakeTimers();
    const pending = showBotCursor({ label: "Reading", idleMs: 18000 });
    await vi.advanceTimersByTimeAsync(800);
    await pending;
    const host = getBotCursorHost();
    expect(host?.shadowRoot?.querySelector(".label")?.textContent).toBe("Watching");
    expect(host?.shadowRoot?.querySelector(".cursor")?.classList.contains("idle")).toBe(false);
    expect(host?.shadowRoot?.querySelector(".banner")?.classList.contains("active")).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(host?.shadowRoot?.querySelector(".cursor")?.classList.contains("idle")).toBe(false);
    await vi.advanceTimersByTimeAsync(9000);
    expect(host?.shadowRoot?.querySelector(".cursor")?.classList.contains("idle")).toBe(true);
  });

  it("mounts each cursor style preset", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: true }),
    });
    for (const style of ["classic-dark", "classic-light", "minimal-dot", "starship", "falcon-booster", "cybertruck", "gork"] as const) {
      await showBotCursor({ label: "Reading", style, size: "medium" });
      const host = getBotCursorHost();
      expect(host?.shadowRoot?.querySelector(".cursor")?.getAttribute("data-style")).toBe(style);
      expect(host?.shadowRoot?.querySelector(".pointer svg")).not.toBeNull();
      removeBotCursor();
    }
  });
});
