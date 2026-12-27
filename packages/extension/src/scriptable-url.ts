const RESTRICTED_PREFIXES = [
  "edge:",
  "chrome:",
  "about:",
  "extension:",
  "chrome-extension:",
  "moz-extension:",
  "devtools:",
  "view-source:",
  "data:",
  "javascript:",
];

function isExtensionStoreUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if (host === "chromewebstore.google.com") {
    return true;
  }
  if (host === "chrome.google.com" && (path === "/webstore" || path.startsWith("/webstore/"))) {
    return true;
  }
  if (host === "microsoftedge.microsoft.com" && (path === "/addons" || path.startsWith("/addons/"))) {
    return true;
  }
  return false;
}

export function isScriptableUrl(url?: string): boolean {
  if (typeof url !== "string") {
    return false;
  }
  const trimmed = url.trim();
  if (trimmed === "") {
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (RESTRICTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol === "file:") {
    return true;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  return !isExtensionStoreUrl(parsed);
}
