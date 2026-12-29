export interface SnapshotElement {
  ref: string;
  tag: string;
  role: string;
  name: string;
  selector: string;
  type?: string;
  value?: string;
  text?: string;
}

export interface PageSnapshot {
  title: string;
  url: string;
  text: string;
  elements: SnapshotElement[];
}

const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[role='button']",
  "[role='link']",
  "[role='textbox']",
  "[contenteditable='true']",
  "summary",
].join(",");

function cssPath(element: Element): string {
  if (element.id) {
    return `#${CSS.escape(element.id)}`;
  }
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 6) {
    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const siblings = [...parent.children].filter((child) => child.tagName === current!.tagName);
    const index = siblings.indexOf(current) + 1;
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
    current = parent;
  }
  return parts.join(" > ");
}

function accessibleName(element: Element): string {
  const aria = element.getAttribute("aria-label");
  if (aria) {
    return aria.trim();
  }
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return (element.labels?.[0]?.textContent ?? element.placeholder ?? element.name ?? "").trim();
  }
  return (element.textContent ?? "").trim().slice(0, 120);
}

function isVisible(element: Element): boolean {
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function collectSnapshot(root: ParentNode = document): PageSnapshot {
  const elements: SnapshotElement[] = [];
  const nodes = [...root.querySelectorAll(INTERACTIVE_SELECTOR)].filter(isVisible);
  nodes.forEach((element, index) => {
    const ref = `e${index + 1}`;
    element.setAttribute("data-grok-mcp-ref", ref);
    const snapshot: SnapshotElement = {
      ref,
      tag: element.tagName.toLowerCase(),
      role: element.getAttribute("role") ?? element.tagName.toLowerCase(),
      name: accessibleName(element),
      selector: cssPath(element),
    };
    if (element instanceof HTMLInputElement || element instanceof HTMLButtonElement) {
      snapshot.type = element.type;
    }
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
      snapshot.value = element.value;
    }
    const text = (element.textContent ?? "").trim();
    if (text) {
      snapshot.text = text.slice(0, 160);
    }
    elements.push(snapshot);
  });

  return {
    title: document.title,
    url: location.href,
    text: (document.body?.innerText ?? "").slice(0, 20_000),
    elements,
  };
}

export function missingTargetMessage(ref?: string | null, selector?: string | null): string {
  if (selector) {
    return `No element matched selector ${selector}`;
  }
  if (ref) {
    return `No element matched ref ${ref}`;
  }
  return "No element matched the given ref or selector.";
}

export function resolveTarget(ref?: string | null, selector?: string | null): Element {
  if (ref) {
    const byRef = document.querySelector(`[data-grok-mcp-ref="${CSS.escape(ref)}"]`);
    if (byRef) {
      return byRef;
    }
  }
  if (selector) {
    try {
      const bySelector = document.querySelector(selector);
      if (bySelector) {
        return bySelector;
      }
    } catch {
      throw new Error(`Invalid selector ${selector}`);
    }
  }
  throw new Error(missingTargetMessage(ref, selector));
}

export function describeClickTarget(element: Element | null | undefined): {
  tagName: string;
  type: string;
  insideForm: boolean;
  role: string;
  text: string;
} {
  if (!element) {
    throw new Error("No element matched the given ref or selector.");
  }
  const tagName = element.tagName.toLowerCase();
  let type = "";
  if (element instanceof HTMLButtonElement || element instanceof HTMLInputElement) {
    type = element.type;
  }
  return {
    tagName,
    type,
    insideForm: element.closest("form") !== null,
    role: element.getAttribute("role") ?? "",
    text: (element.textContent ?? "").trim(),
  };
}

export function clickElement(element: Element): void {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Target is not an HTML element.");
  }
  element.scrollIntoView({ block: "center", inline: "center" });
  element.click();
}

export function typeIntoElement(element: Element, text: string, clear: boolean): void {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    if (clear) {
      element.value = "";
    }
    element.value = `${clear ? "" : element.value}${text}`;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    element.focus();
    if (clear) {
      element.textContent = "";
    }
    element.textContent = `${element.textContent ?? ""}${text}`;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  throw new Error("Target is not a text input.");
}

export function selectOption(element: Element, value: string): void {
  if (!(element instanceof HTMLSelectElement)) {
    throw new Error("Target is not a <select> element.");
  }
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

export function pressKey(element: Element | null, key: string): void {
  const target = element ?? document.activeElement ?? document.body;
  const eventInit: KeyboardEventInit = { key, bubbles: true, cancelable: true };
  target.dispatchEvent(new KeyboardEvent("keydown", eventInit));
  target.dispatchEvent(new KeyboardEvent("keyup", eventInit));
}

export function scrollPage(options: {
  direction?: "up" | "down" | "left" | "right";
  amount?: number;
  element?: Element | null;
}): void {
  const amount = options.amount ?? 600;
  const direction = options.direction ?? "down";
  const dx = direction === "left" ? -amount : direction === "right" ? amount : 0;
  const dy = direction === "up" ? -amount : direction === "down" ? amount : 0;
  if (options.element) {
    options.element.scrollBy(dx, dy);
    return;
  }
  window.scrollBy(dx, dy);
}

export function pageHasWaitTarget(options: {
  text?: string | null;
  selector?: string | null;
  ref?: string | null;
}): boolean {
  if (options.ref && document.querySelector(`[data-grok-mcp-ref="${CSS.escape(options.ref)}"]`)) {
    return true;
  }
  if (options.selector && document.querySelector(options.selector)) {
    return true;
  }
  if (options.text && (document.body?.innerText ?? "").includes(options.text)) {
    return true;
  }
  return false;
}
