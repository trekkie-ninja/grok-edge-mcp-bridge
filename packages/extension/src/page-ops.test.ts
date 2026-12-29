/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { collectSnapshot, describeClickTarget, resolveTarget } from "./page-ops.js";
import { nextBackoffMs } from "./reconnect.js";
import { evaluateClickGuardrails } from "@grok-edge-mcp/shared";

describe("page snapshot refs", () => {
  it("assigns stable refs to visible interactive elements", () => {
    document.body.innerHTML = `
      <main>
        <h1>Checkout</h1>
        <form>
          <label>Email <input id="email" type="email" /></label>
          <button type="submit">Pay</button>
          <button type="button">Cancel</button>
        </form>
      </main>
    `;
    for (const element of document.querySelectorAll("*")) {
      Object.defineProperty(element, "getBoundingClientRect", {
        value: () => ({ width: 120, height: 24, top: 0, left: 0, bottom: 24, right: 120, x: 0, y: 0, toJSON: () => ({}) }),
      });
    }
    const snapshot = collectSnapshot();
    expect(snapshot.elements.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.elements[0]?.ref).toBe("e1");
    const submit = snapshot.elements.find((element) => element.type === "submit");
    expect(submit).toBeDefined();
    const target = resolveTarget(submit?.ref, undefined);
    const info = describeClickTarget(target);
    const decision = evaluateClickGuardrails({ readOnly: false, noSubmit: true }, info);
    expect(decision.allowed).toBe(false);
  });

  it("matches the first element for a comma-separated selector and names a miss clearly", () => {
    document.body.innerHTML = `<button id="save">Save</button><a id="home" href="/">Home</a>`;
    expect(resolveTarget(undefined, "#missing, #save").id).toBe("save");
    expect(() => resolveTarget(undefined, "#nope, .also-missing")).toThrow("No element matched selector #nope, .also-missing");
    expect(() => describeClickTarget(null)).toThrow("No element matched the given ref or selector.");
  });
});

describe("MV3 reconnect backoff", () => {
  it("grows exponentially and caps at 30 seconds", () => {
    expect(nextBackoffMs(0)).toBe(1000);
    expect(nextBackoffMs(1)).toBe(2000);
    expect(nextBackoffMs(2)).toBe(4000);
    expect(nextBackoffMs(10)).toBe(30_000);
  });
});
