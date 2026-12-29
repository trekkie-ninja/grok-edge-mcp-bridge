import { describe, expect, it } from "vitest";
import { isScriptableUrl } from "./scriptable-url.js";

describe("isScriptableUrl", () => {
  it("allows http, https, and file pages", () => {
    expect(isScriptableUrl("https://example.com/path")).toBe(true);
    expect(isScriptableUrl("http://127.0.0.1:3000")).toBe(true);
    expect(isScriptableUrl("file:///tmp/page.html")).toBe(true);
  });

  it("rejects browser, extension, and opaque URLs", () => {
    expect(isScriptableUrl("edge://extensions")).toBe(false);
    expect(isScriptableUrl("chrome://settings")).toBe(false);
    expect(isScriptableUrl("about:blank")).toBe(false);
    expect(isScriptableUrl("extension://abcdef/popup.html")).toBe(false);
    expect(isScriptableUrl("chrome-extension://abcdef/popup.html")).toBe(false);
    expect(isScriptableUrl("devtools://devtools/bundled/inspector.html")).toBe(false);
    expect(isScriptableUrl("view-source:https://example.com")).toBe(false);
    expect(isScriptableUrl("data:text/html,hello")).toBe(false);
    expect(isScriptableUrl("javascript:alert(1)")).toBe(false);
    expect(isScriptableUrl("")).toBe(false);
    expect(isScriptableUrl(undefined)).toBe(false);
  });

  it("rejects extension store hosts", () => {
    expect(isScriptableUrl("https://chromewebstore.google.com/detail/foo")).toBe(false);
    expect(isScriptableUrl("https://chrome.google.com/webstore/category/extensions")).toBe(false);
    expect(isScriptableUrl("https://microsoftedge.microsoft.com/addons/detail/foo")).toBe(false);
    expect(isScriptableUrl("https://chrome.google.com/")).toBe(true);
    expect(isScriptableUrl("https://microsoftedge.microsoft.com/insider")).toBe(true);
  });
});
