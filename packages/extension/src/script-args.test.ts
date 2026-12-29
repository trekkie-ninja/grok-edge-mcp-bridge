import { describe, expect, it } from "vitest";
import { sanitizeScriptArgs, scriptArgsContainUndefined } from "./script-args.js";

describe("sanitizeScriptArgs", () => {
  it("replaces undefined array entries and nested values with null", () => {
    expect(sanitizeScriptArgs(["e19", undefined, true])).toEqual(["e19", null, true]);
    expect(sanitizeScriptArgs({ ref: undefined, selector: "#bio", nested: { clear: undefined } })).toEqual({
      selector: "#bio",
      nested: {},
    });
    expect(scriptArgsContainUndefined(sanitizeScriptArgs([undefined, { amount: undefined }]))).toBe(false);
  });

  it("drops prototype-polluting keys while copying nested script arguments", () => {
    const polluted = JSON.parse('{"selector":"#bio","__proto__":{"polluted":true},"constructor":{"prototype":{}}}') as Record<
      string,
      unknown
    >;
    const sanitized = sanitizeScriptArgs(polluted);
    expect(sanitized).toEqual({ selector: "#bio" });
    expect(Object.getPrototypeOf(sanitized)).toBeNull();
    expect(Object.prototype).not.toHaveProperty("polluted");
  });
});
