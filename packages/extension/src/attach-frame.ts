export const ATTACH_FRAME_ID = "grok-edge-mcp-attach-frame";

export function showAttachFrame(): void {
  if (document.getElementById(ATTACH_FRAME_ID)) {
    return;
  }
  const host = document.createElement("div");
  host.id = ATTACH_FRAME_ID;
  host.setAttribute("aria-hidden", "true");
  host.style.setProperty("pointer-events", "none", "important");
  host.style.setProperty("position", "fixed", "important");
  host.style.setProperty("inset", "0", "important");
  host.style.setProperty("z-index", "2147483646", "important");

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; }
    .frame {
      position: fixed;
      inset: 0;
      pointer-events: none;
      box-shadow: inset 0 0 0 2px rgba(15, 118, 110, 0.7), inset 0 0 0 3px rgba(255, 255, 255, 0.35);
    }
    .frame.active {
      animation: grok-attach-pulse 1.6s ease-in-out infinite;
    }
    @keyframes grok-attach-pulse {
      0%, 100% {
        box-shadow: inset 0 0 0 3px rgba(45, 212, 191, 0.85), inset 0 0 18px rgba(20, 184, 166, 0.35), inset 0 0 0 4px rgba(255, 255, 255, 0.4);
      }
      50% {
        box-shadow: inset 0 0 0 4px rgba(94, 234, 212, 1), inset 0 0 28px rgba(20, 184, 166, 0.6), inset 0 0 0 5px rgba(255, 255, 255, 0.55);
      }
    }
  `;
  const frame = document.createElement("div");
  frame.className = "frame";
  shadow.append(style, frame);
  document.documentElement.appendChild(host);
}

export function setAttachFrameActive(active: boolean): void {
  const frame = document.getElementById(ATTACH_FRAME_ID)?.shadowRoot?.querySelector(".frame");
  frame?.classList.toggle("active", active);
}

export function removeAttachFrame(): void {
  document.getElementById(ATTACH_FRAME_ID)?.remove();
}
