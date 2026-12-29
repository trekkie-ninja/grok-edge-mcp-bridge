import { isScriptableUrl } from "./scriptable-url.js";

export function sanitizeScriptArgs<T>(value: T): T {
  if (value === undefined) {
    return null as T;
  }
  // JSON round-trip converts array `undefined` to `null` and drops object
  // `undefined` keys without writing attacker-controlled property names.
  return JSON.parse(JSON.stringify(value)) as T;
}

export function scriptArgsContainUndefined(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some((entry) => scriptArgsContainUndefined(entry));
  }
  if (value && typeof value === "object") {
    return Object.values(value).some((entry) => scriptArgsContainUndefined(entry));
  }
  return false;
}

export function optionalScriptString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export async function executeTabScript<T>(
  tabId: number,
  func: (...args: never[]) => T | Promise<T>,
  args: unknown[] = [],
): Promise<T> {
  let tabUrl: string | undefined;
  try {
    const tab = await chrome.tabs.get(tabId);
    tabUrl = tab.url;
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
  if (!isScriptableUrl(tabUrl)) {
    throw new Error("Cannot access this browser page.");
  }
  const sanitized = sanitizeScriptArgs(args);
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: func as (...args: unknown[]) => T,
      args: sanitized,
    });
    return result?.result as T;
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
}
