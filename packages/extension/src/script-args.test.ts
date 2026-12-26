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
});
