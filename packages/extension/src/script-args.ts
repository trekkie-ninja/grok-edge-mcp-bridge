import { isScriptableUrl } from "./scriptable-url.js";

export function sanitizeScriptArgs<T>(value: T): T {
  return sanitizeValue(value) as T;
}

const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function sanitizeValue(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeValue(entry));
  }
  if (value && typeof value === "object") {
    const sanitized = Object.create(null) as Record<string, unknown>;
    for (const [key, entry] of Object.entries(value)) {
      if (UNSAFE_OBJECT_KEYS.has(key) || entry === undefined) {
        continue;
      }
      sanitized[key] = sanitizeValue(entry);
    }
    return sanitized;
  }
  return value;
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
