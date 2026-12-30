import { describe, expect, it } from "vitest";
import { decodeNativeMessages, encodeNativeMessage } from "./native-messaging.js";
import { nativeHostManifest } from "./native-manifest.js";
import { renderLaunchdPlist, renderSystemdUnit } from "./service.js";

describe("native messaging framing", () => {
  it("round-trips a length-prefixed JSON message", () => {
    const encoded = encodeNativeMessage({ type: "status", id: "1" });
    const decoded = decodeNativeMessages(encoded);
    expect(decoded.messages).toEqual([{ type: "status", id: "1" }]);
    expect(decoded.rest.length).toBe(0);
  });

  it("keeps a partial trailing frame for the next chunk", () => {
    const first = encodeNativeMessage({ type: "hello" });
    const second = encodeNativeMessage({ type: "ensure_running" });
    const partial = Buffer.concat([first, second.subarray(0, 3)]);
    const decoded = decodeNativeMessages(partial);
    expect(decoded.messages).toEqual([{ type: "hello" }]);
    expect(decoded.rest.length).toBe(3);
  });
});

describe("native host manifest", () => {
  it("locks the host to the pinned extension id", () => {
    const manifest = nativeHostManifest("/opt/native-host");
    expect(manifest.allowed_origins).toEqual(["chrome-extension://odhocdnphhjhngkogcpdaengbfhgcemk/"]);
    expect(manifest.type).toBe("stdio");
  });

  it("adds configured store extension ids to the native messaging allowlist", () => {
    const manifest = nativeHostManifest("/opt/native-host", [
      "odhocdnphhjhngkogcpdaengbfhgcemk",
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    ]);
    expect(manifest.allowed_origins).toEqual([
      "chrome-extension://odhocdnphhjhngkogcpdaengbfhgcemk/",
      "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/",
      "chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/",
    ]);
  });
});

describe("autostart units", () => {
  it("restarts the user service after a crash", () => {
    const unit = renderSystemdUnit({
      nodePath: "/usr/bin/node",
      cliPath: "/home/max/.local/share/grok-edge-mcp-bridge/cli.mjs",
      installDir: "/home/max/.local/share/grok-edge-mcp-bridge",
    });
    expect(unit).toContain("Restart=always");
    expect(unit).toContain('ExecStart="/usr/bin/node"');
    expect(unit).toContain("start --managed");
    expect(unit).toContain("GROK_EDGE_MCP_MANAGED=1");
  });

  it("keeps the macOS launch agent alive", () => {
    const plist = renderLaunchdPlist({
      nodePath: "/usr/local/bin/node",
      cliPath: "/Users/max/Library/Application Support/grok-edge-mcp-bridge/app/cli.mjs",
      installDir: "/Users/max/Library/Application Support/grok-edge-mcp-bridge/app",
    });
    expect(plist).toContain("<key>KeepAlive</key>");
    expect(plist).toContain("<true/>");
    expect(plist).toContain("--managed");
  });
});
