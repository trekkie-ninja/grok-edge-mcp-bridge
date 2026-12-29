import { beforeEach, describe, expect, it, vi } from "vitest";
import { scriptArgsContainUndefined } from "./script-args.js";

const executeScript = vi.fn(async (injection: { args?: unknown[] }): Promise<Array<{ result: unknown }>> => {
  if (scriptArgsContainUndefined(injection.args ?? [])) {
    throw new Error("Value is unserializable");
  }
  return [
    {
      result: {
        tagName: "button",
        type: "button",
        insideForm: false,
        role: "button",
        text: "Save",
      },
    },
  ];
});

vi.stubGlobal("chrome", {
  storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } },
  runtime: {
    onMessage: { addListener: vi.fn() },
    onInstalled: { addListener: vi.fn() },
    lastError: undefined,
    openOptionsPage: vi.fn(async () => undefined),
  },
  tabs: {
    onRemoved: { addListener: vi.fn() },
    onUpdated: { addListener: vi.fn() },
    get: vi.fn(async () => ({ id: 7, windowId: 1, title: "Sponsors", url: "https://github.com/sponsors" })),
    query: vi.fn(async () => []),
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

describe("executeScript args serialization", () => {
  beforeEach(() => {
    executeScript.mockClear();
  });

  it("never passes undefined args for tools with omitted optional parameters", async () => {
    const { runTool, setAttachedTabsForTest } = await import("./background.js");
    setAttachedTabsForTest([7], { readOnly: false, showBotCursor: true });

    executeScript.mockImplementation(async (injection: { args?: unknown[] }): Promise<Array<{ result: unknown }>> => {
      if (scriptArgsContainUndefined(injection.args ?? [])) {
        throw new Error("Value is unserializable");
      }
      const first = injection.args?.[0];
      if (first === "Waiting" || injection.args?.includes("Waiting")) {
        return [{ result: true }];
      }
      if (injection.args?.length === 3 && injection.args[2] === "e19") {
        return [{ result: true }];
      }
      return [
        {
          result: {
            tagName: "button",
            type: "button",
            insideForm: false,
            role: "button",
            text: "Save",
          },
        },
      ];
    });

    await runTool("click", { tabId: 7, selector: "#sponsors-short-bio" });
    await runTool("type_text", { tabId: 7, ref: "e19", text: "hello", clear: true });
    await runTool("type_text", { tabId: 7, selector: "#sponsors-short-bio", text: "hello", clear: true });
    await runTool("press_key", { tabId: 7, key: "Tab" });
    await runTool("scroll", { tabId: 7 });
    await runTool("select_option", { tabId: 7, selector: "#plan", value: "gold" });
    await runTool("wait_for", { tabId: 7, selector: "#sponsors-short-bio" });

    expect(executeScript).toHaveBeenCalled();
    for (const call of executeScript.mock.calls) {
      const injection = call[0] as { args?: unknown[] };
      expect(scriptArgsContainUndefined(injection.args ?? [])).toBe(false);
      for (const arg of injection.args ?? []) {
        expect(arg).not.toBeUndefined();
      }
    }
  });
});
