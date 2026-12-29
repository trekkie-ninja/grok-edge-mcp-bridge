import { removeAttachFrame, setAttachFrameActive, showAttachFrame } from "./attach-frame.js";
import { hideBotCursor, motionForTool, removeBotCursor, showBotCursor } from "./bot-cursor.js";
import {
  clickElement,
  collectSnapshot,
  describeClickTarget,
  pageHasWaitTarget,
  pressKey,
  resolveTarget,
  scrollPage,
  selectOption,
  typeIntoElement,
} from "./page-ops.js";

interface ConsoleErrorEntry {
  timestamp: string;
  message: string;
}

const consoleErrors: ConsoleErrorEntry[] = [];

function record(message: string): void {
  consoleErrors.push({ timestamp: new Date().toISOString(), message });
  if (consoleErrors.length > 100) {
    consoleErrors.shift();
  }
}

if (!(globalThis as unknown as { grokEdgeMcpInstalled?: boolean }).grokEdgeMcpInstalled) {
  (globalThis as unknown as { grokEdgeMcpInstalled?: boolean }).grokEdgeMcpInstalled = true;

  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    record(args.map((arg) => String(arg)).join(" "));
    originalError(...args);
  };

  window.addEventListener("error", (event) => {
    record(event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    record(String(event.reason));
  });

  (globalThis as unknown as { grokEdgeMcp: unknown }).grokEdgeMcp = {
    collectSnapshot,
    resolveTarget,
    describeClickTarget,
    clickElement,
    typeIntoElement,
    selectOption,
    pressKey,
    scrollPage,
    pageHasWaitTarget,
    showBotCursor,
    hideBotCursor,
    removeBotCursor,
    motionForTool,
    showAttachFrame,
    setAttachFrameActive,
    removeAttachFrame,
    consoleErrors,
  };
}
