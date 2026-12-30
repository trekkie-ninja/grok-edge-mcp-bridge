import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadOrCreateConfig } from "./config.js";

describe("default bridge config", () => {
  it("binds MCP to localhost until Tailscale is opted in", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "grok-edge-mcp-config-"));
    const config = await loadOrCreateConfig(dir);
    expect(config.bindMode).toBe("localhost");
    expect(config.preferTailscale).toBe(false);
    const saved = JSON.parse(await readFile(path.join(dir, "config.json"), "utf8")) as { bindMode: string };
    expect(saved.bindMode).toBe("localhost");
  });
});
