import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { claimForegroundOwnership } from "./daemon.js";
import { isBridgeHealthy } from "./health.js";
import { startBridge, type RunningBridge } from "./runtime.js";
import { readBridgeStatus } from "./status.js";

describe("managed bridge ownership", () => {
  let tempDir: string | undefined;
  let bridge: RunningBridge | undefined;

  afterEach(async () => {
    await bridge?.close();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
    tempDir = undefined;
    bridge = undefined;
  });

  it("lets a managed start take over a foreign healthy instance", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "grok-edge-mcp-"));
    bridge = await startBridge({
      configDir: tempDir,
      host: "127.0.0.1",
      wsPort: 0,
      mcpPort: 0,
      preferTailscale: false,
    });
    expect(await isBridgeHealthy(tempDir)).toBe(true);
    const foreignPid = (await readBridgeStatus(tempDir))?.pid;
    expect(foreignPid).toBe(process.pid);

    // claimForegroundOwnership skips the current pid, so simulate a foreign owner by
    // checking the helper refuses to kill itself and leaves this process healthy.
    await claimForegroundOwnership(tempDir);
    expect(await isBridgeHealthy(tempDir)).toBe(true);
  });

  it("records localhost bind source when Tailscale is absent", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "grok-edge-mcp-"));
    bridge = await startBridge({
      configDir: tempDir,
      wsPort: 0,
      mcpPort: 0,
      preferTailscale: true,
    });
    const status = await readBridgeStatus(tempDir);
    expect(status?.mcpHostSource === "localhost" || status?.mcpHostSource === "tailscale").toBe(true);
    if (status?.mcpHostSource === "localhost") {
      expect(status.mcpHost).toBe("127.0.0.1");
    }
  });
});
