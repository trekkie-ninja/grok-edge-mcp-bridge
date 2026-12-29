import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UiRequest, UiSnapshot } from "./types.js";

type MessageListener = (
  message: UiRequest,
  sender: unknown,
  sendResponse: (snapshot: UiSnapshot) => void,
) => boolean;

const tabs = new Map<number, { id: number; windowId: number; title: string; url: string }>();
const executeScript = vi.fn(async (injection: { target?: { tabId?: number } }) => {
  const tabId = injection.target?.tabId;
  const url = tabId !== undefined ? tabs.get(tabId)?.url : undefined;
  if (url?.startsWith("edge://") || url?.startsWith("chrome://")) {
    throw new Error("Cannot access chrome:// and edge:// URLs");
  }
  return [{ result: undefined }];
});

const messageListeners: MessageListener[] = [];

vi.stubGlobal("chrome", {
  storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } },
  runtime: {
    onMessage: {
      addListener: vi.fn((listener: MessageListener) => {
        messageListeners.push(listener);
      }),
    },
    onInstalled: { addListener: vi.fn() },
    lastError: undefined,
    openOptionsPage: vi.fn(async () => undefined),
  },
  tabs: {
    onRemoved: { addListener: vi.fn() },
    onUpdated: { addListener: vi.fn() },
    get: vi.fn(async (tabId: number) => {
      const tab = tabs.get(tabId);
      if (!tab) {
        throw new Error(`No tab ${tabId}`);
      }
      return tab;
    }),
    query: vi.fn(async () => [...tabs.values()]),
    update: vi.fn(async () => undefined),
    captureVisibleTab: vi.fn(async () => "data:image/png;base64,abc"),
  },
  action: {
    setBadgeText: vi.fn(async () => undefined),
    setBadgeBackgroundColor: vi.fn(async () => undefined),
  },
  alarms: { create: vi.fn(), onAlarm: { addListener: vi.fn() } },
  scripting: { executeScript },
  windows: { update: vi.fn(async () => undefined) },
  sidePanel: { setPanelBehavior: vi.fn(async () => undefined) },
});

describe("restricted tab handling", () => {
  beforeEach(() => {
    tabs.clear();
    executeScript.mockClear();
    tabs.set(1, { id: 1, windowId: 1, title: "Extensions", url: "edge://extensions" });
    tabs.set(2, { id: 2, windowId: 1, title: "Example", url: "https://example.com" });
  });

  it("refuses to attach a restricted browser page and never injects into it", async () => {
    const { handleUi, setAttachedTabsForTest } = await import("./background.js");
    setAttachedTabsForTest([]);

    await expect(handleUi({ type: "attach", tabId: 1 })).rejects.toThrow("Edge doesn't allow extensions to control this page.");
    expect(executeScript).not.toHaveBeenCalled();
  });

  it("lets detach_all and cursor cleanup survive restricted attached tabs", async () => {
    const { handleUi, setAttachedTabsForTest } = await import("./background.js");
    setAttachedTabsForTest([1, 2], { showBotCursor: true });

    const afterCursor = await handleUi({ type: "set_bot_cursor", enabled: false });
    expect(afterCursor.state.attachedTabIds).toEqual([1, 2]);

    const afterDetach = await handleUi({ type: "detach_all" });
    expect(afterDetach.state.attachedTabIds).toEqual([]);
    expect(afterDetach.tabs.find((tab) => tab.tabId === 1)?.attached).toBe(false);
    for (const call of executeScript.mock.calls) {
      const injection = call[0] as { target?: { tabId?: number } };
      expect(injection.target?.tabId).not.toBe(1);
    }
  });

  it("still calls sendResponse with lastError when a UI action throws", async () => {
    await import("./background.js");
    const listener = messageListeners[0];
    expect(listener).toBeTypeOf("function");

    const snapshot = await new Promise<UiSnapshot>((resolve) => {
      const keepAlive = listener!({ type: "attach", tabId: 1 }, {}, resolve);
      expect(keepAlive).toBe(true);
    });

    expect(snapshot.state.lastError).toBe("Edge doesn't allow extensions to control this page.");
    expect(snapshot.tabs.some((tab) => tab.tabId === 1 && tab.attached)).toBe(false);
  });
});
