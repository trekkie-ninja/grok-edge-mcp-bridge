/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountUi } from "./ui.js";
import type { UiRequest, UiSnapshot } from "./types.js";

function snapshot(overrides: Partial<UiSnapshot["state"]> = {}): UiSnapshot {
  return {
    state: {
      token: "",
      wsUrl: "ws://127.0.0.1:17373",
      connected: false,
      lastError: "Paste the extension token from `grok-edge-mcp-bridge token`.",
      attachedTabIds: [],
      globalGuards: { readOnly: true, noSubmit: true },
      tabOverrides: {},
      showPageIndicator: true,
      showBotCursor: true,
      recentAudit: [],
      ...overrides,
    },
    tabs: [],
    attached: [],
  };
}

describe("popup pairing form", () => {
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("keeps a pasted token across periodic refreshes and saves it on submit", async () => {
    vi.useFakeTimers();
    const requests: UiRequest[] = [];
    let current = snapshot();
    const send = async (request: UiRequest): Promise<UiSnapshot> => {
      requests.push(request);
      if (request.type === "save_pairing") {
        current = snapshot({ token: request.token, wsUrl: request.wsUrl, lastError: "" });
      }
      return current;
    };

    const root = document.createElement("div");
    document.body.append(root);
    dispose = mountUi(root, { pollMs: 2000, send });
    await vi.runOnlyPendingTimersAsync();
    await Promise.resolve();

    const token = root.querySelector<HTMLInputElement>("#pairing-token");
    const form = root.querySelector("form");
    expect(token).not.toBeNull();
    expect(form).not.toBeNull();

    token!.focus();
    token!.value = "pasted-extension-token";
    token!.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.advanceTimersByTimeAsync(2500);
    await Promise.resolve();

    const tokenAfterRefresh = root.querySelector<HTMLInputElement>("#pairing-token");
    expect(tokenAfterRefresh).toBe(token);
    expect(tokenAfterRefresh?.value).toBe("pasted-extension-token");

    form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await Promise.resolve();
    await Promise.resolve();

    expect(requests.some((request) => request.type === "save_pairing" && request.token === "pasted-extension-token")).toBe(
      true,
    );
    expect(root.querySelector<HTMLInputElement>("#pairing-token")?.value).toBe("pasted-extension-token");
  });

  it("persists the animated bot cursor toggle through the UI request", async () => {
    const requests: UiRequest[] = [];
    let current = snapshot({ showBotCursor: true });
    const send = async (request: UiRequest): Promise<UiSnapshot> => {
      requests.push(request);
      if (request.type === "set_bot_cursor") {
        current = snapshot({ showBotCursor: request.enabled });
      }
      return current;
    };

    const root = document.createElement("div");
    document.body.append(root);
    dispose = mountUi(root, { pollMs: 60_000, send });
    await Promise.resolve();
    await Promise.resolve();

    const toggle = root.querySelector<HTMLInputElement>("#toggle-bot-cursor");
    expect(toggle?.checked).toBe(true);
    toggle!.checked = false;
    toggle!.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();
    await Promise.resolve();

    expect(requests.some((request) => request.type === "set_bot_cursor" && request.enabled === false)).toBe(true);
  });
});
