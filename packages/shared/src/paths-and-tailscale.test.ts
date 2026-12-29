import { describe, expect, it } from "vitest";
import { getConfigDir, getInstallDir } from "./config-paths.js";
import { detectTailscaleIpv4, isTailscaleIpv4, resolveMcpBindHost } from "./tailscale.js";

describe("cross-platform config paths", () => {
  it("uses APPDATA on Windows", () => {
    expect(
      getConfigDir({
        platform: "win32",
        homedir: "C:\\Users\\Max",
        env: { APPDATA: "C:\\Users\\Max\\AppData\\Roaming" },
      }),
    ).toBe("C:\\Users\\Max\\AppData\\Roaming\\grok-edge-mcp-bridge");
  });

  it("uses Application Support on macOS", () => {
    expect(
      getConfigDir({
        platform: "darwin",
        homedir: "/Users/max",
        env: {},
      }),
    ).toBe("/Users/max/Library/Application Support/grok-edge-mcp-bridge");
  });

  it("uses XDG_CONFIG_HOME on Linux", () => {
    expect(
      getConfigDir({
        platform: "linux",
        homedir: "/home/max",
        env: { XDG_CONFIG_HOME: "/home/max/.config" },
      }),
    ).toBe("/home/max/.config/grok-edge-mcp-bridge");
  });

  it("honors GROK_EDGE_MCP_HOME overrides", () => {
    expect(getConfigDir({ env: { GROK_EDGE_MCP_HOME: "/tmp/custom-bridge" } })).toContain("custom-bridge");
  });

  it("installs runtime files in a user data directory", () => {
    expect(
      getInstallDir({
        platform: "linux",
        homedir: "/home/max",
        env: {},
      }),
    ).toBe("/home/max/.local/share/grok-edge-mcp-bridge");
    expect(
      getInstallDir({
        platform: "darwin",
        homedir: "/Users/max",
        env: {},
      }),
    ).toBe("/Users/max/Library/Application Support/grok-edge-mcp-bridge/app");
    expect(
      getInstallDir({
        platform: "win32",
        homedir: "C:\\Users\\Max",
        env: { LOCALAPPDATA: "C:\\Users\\Max\\AppData\\Local" },
      }),
    ).toBe("C:\\Users\\Max\\AppData\\Local\\grok-edge-mcp-bridge");
  });
});

describe("Tailscale IPv4 detection", () => {
  it("accepts the 100.64.0.0/10 CGNAT range", () => {
    expect(isTailscaleIpv4("100.64.0.0")).toBe(true);
    expect(isTailscaleIpv4("100.101.22.9")).toBe(true);
    expect(isTailscaleIpv4("100.127.255.255")).toBe(true);
    expect(isTailscaleIpv4("100.63.255.255")).toBe(false);
    expect(isTailscaleIpv4("100.128.0.0")).toBe(false);
    expect(isTailscaleIpv4("192.168.1.10")).toBe(false);
  });

  it("prefers a tailscale0 interface", () => {
    const address = detectTailscaleIpv4({
      eth0: [{ address: "192.168.1.20", family: "IPv4", internal: false }],
      tailscale0: [{ address: "100.92.1.4", family: "IPv4", internal: false }],
      utun3: [{ address: "100.64.8.8", family: "IPv4", internal: false }],
    });
    expect(address).toBe("100.92.1.4");
  });

  it("defaults MCP bind to Tailscale when present and localhost otherwise", () => {
    expect(
      resolveMcpBindHost({
        interfaces: {
          tailscale0: [{ address: "100.80.0.2", family: "IPv4", internal: false }],
        },
      }),
    ).toEqual({ host: "100.80.0.2", source: "tailscale" });

    expect(resolveMcpBindHost({ interfaces: {} })).toEqual({ host: "127.0.0.1", source: "localhost" });
  });

  it("refuses wildcard bind hosts", () => {
    expect(() => resolveMcpBindHost({ explicitHost: "0.0.0.0" })).toThrow(/Refusing to bind/);
  });
});
