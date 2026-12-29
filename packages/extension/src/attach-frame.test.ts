/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { ATTACH_FRAME_ID, removeAttachFrame, setAttachFrameActive, showAttachFrame } from "./attach-frame.js";

describe("attach frame", () => {
  afterEach(() => {
    removeAttachFrame();
  });

  it("mounts a non-interactive viewport border and can pulse while active", () => {
    showAttachFrame();
    const host = document.getElementById(ATTACH_FRAME_ID);
    expect(host).not.toBeNull();
    expect(host?.style.pointerEvents).toBe("none");
    expect(host?.shadowRoot?.querySelector(".frame")).not.toBeNull();
    setAttachFrameActive(true);
    expect(host?.shadowRoot?.querySelector(".frame")?.classList.contains("active")).toBe(true);
    setAttachFrameActive(false);
    expect(host?.shadowRoot?.querySelector(".frame")?.classList.contains("active")).toBe(false);
    removeAttachFrame();
    expect(document.getElementById(ATTACH_FRAME_ID)).toBeNull();
  });
});
