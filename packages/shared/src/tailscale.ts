import os from "node:os";
import { ipv4ToInt, TAILSCALE_CGNAT_END, TAILSCALE_CGNAT_START } from "./constants.js";

export interface NetworkInterfaceInfo {
  address: string;
  family: string | number;
  internal: boolean;
}

export type NetworkInterfaceMap = NodeJS.Dict<NetworkInterfaceInfo[]>;

export function isTailscaleIpv4(address: string): boolean {
  const value = ipv4ToInt(address);
  if (value < 0) {
    return false;
  }
  return value >= TAILSCALE_CGNAT_START && value <= TAILSCALE_CGNAT_END;
}

export function detectTailscaleIpv4(
  interfaces: NetworkInterfaceMap = os.networkInterfaces(),
): string | undefined {
  const preferredNames = ["tailscale0", "Tailscale", "tailscale"];
  const candidates: Array<{ name: string; address: string }> = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) {
      continue;
    }
    for (const entry of entries) {
      const family = String(entry.family);
      if ((family === "IPv4" || family === "4") && !entry.internal && isTailscaleIpv4(entry.address)) {
        candidates.push({ name, address: entry.address });
      }
    }
  }

  for (const preferred of preferredNames) {
    const match = candidates.find((candidate) => candidate.name === preferred);
    if (match) {
      return match.address;
    }
  }

  return candidates[0]?.address;
}

export function isForbiddenBindHost(host: string): boolean {
  return host === "0.0.0.0" || host === "::" || host === "[::]";
}

export function resolveMcpBindHost(options: {
  explicitHost?: string;
  interfaces?: NetworkInterfaceMap;
  preferTailscale?: boolean;
}): { host: string; source: "explicit" | "tailscale" | "localhost" } {
  if (options.explicitHost) {
    if (isForbiddenBindHost(options.explicitHost)) {
      throw new Error(
        `Refusing to bind MCP to ${options.explicitHost}. Use 127.0.0.1 or a Tailscale address.`,
      );
    }
    return { host: options.explicitHost, source: "explicit" };
  }

  const preferTailscale = options.preferTailscale ?? true;
  if (preferTailscale) {
    const tailscale = detectTailscaleIpv4(options.interfaces);
    if (tailscale) {
      return { host: tailscale, source: "tailscale" };
    }
  }

  return { host: "127.0.0.1", source: "localhost" };
}
