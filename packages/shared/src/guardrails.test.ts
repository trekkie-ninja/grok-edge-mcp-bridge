import { describe, expect, it } from "vitest";
import {
  evaluateClickGuardrails,
  evaluateKeyGuardrails,
  evaluateToolGuardrails,
  isSubmitControl,
  resolveGuardrails,
} from "./guardrails.js";

describe("guardrails", () => {
  it("blocks mutating tools in read-only mode and allows observation tools", () => {
    const state = { readOnly: true, noSubmit: true };
    expect(evaluateToolGuardrails("click", state).allowed).toBe(false);
    expect(evaluateToolGuardrails("type_text", state).allowed).toBe(false);
    expect(evaluateToolGuardrails("navigate_tab", state).allowed).toBe(false);
    expect(evaluateToolGuardrails("press_key", state).allowed).toBe(false);
    expect(evaluateToolGuardrails("select_option", state).allowed).toBe(false);
    expect(evaluateToolGuardrails("screenshot_tab", state).allowed).toBe(true);
    expect(evaluateToolGuardrails("get_page_snapshot", state).allowed).toBe(true);
    expect(evaluateToolGuardrails("scroll", state).allowed).toBe(true);
    expect(evaluateToolGuardrails("list_attached_tabs", state).allowed).toBe(true);
  });

  it("allows mutating tools when read-only is disabled", () => {
    const state = { readOnly: false, noSubmit: true };
    expect(evaluateToolGuardrails("click", state).allowed).toBe(true);
    expect(evaluateToolGuardrails("type_text", state).allowed).toBe(true);
  });

  it("uses per-tab overrides ahead of global defaults", () => {
    const resolved = resolveGuardrails({ readOnly: true, noSubmit: true }, { readOnly: false });
    expect(resolved).toEqual({ readOnly: false, noSubmit: true });
  });

  it("detects submit controls and blocks them when no-submit is enabled", () => {
    expect(isSubmitControl({ tagName: "input", type: "submit", insideForm: true })).toBe(true);
    expect(isSubmitControl({ tagName: "button", type: "submit", insideForm: true })).toBe(true);
    expect(isSubmitControl({ tagName: "button", type: "", insideForm: true })).toBe(true);
    expect(isSubmitControl({ tagName: "button", type: "button", insideForm: true })).toBe(false);

    const blocked = evaluateClickGuardrails(
      { readOnly: false, noSubmit: true },
      { tagName: "button", type: "submit", insideForm: true },
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toMatch(/No-submit/);

    const allowed = evaluateClickGuardrails(
      { readOnly: false, noSubmit: false },
      { tagName: "button", type: "submit", insideForm: true },
    );
    expect(allowed.allowed).toBe(true);
  });

  it("blocks Enter in a form when no-submit is enabled", () => {
    const blocked = evaluateKeyGuardrails({ readOnly: false, noSubmit: true }, "Enter", true);
    expect(blocked.allowed).toBe(false);
    const allowed = evaluateKeyGuardrails({ readOnly: false, noSubmit: true }, "Enter", false);
    expect(allowed.allowed).toBe(true);
  });
});
