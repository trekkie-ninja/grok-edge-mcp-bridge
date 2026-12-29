import net from "node:net";
import { WS_DEFAULT_HOST } from "@grok-edge-mcp/shared/node";
import { isPidAlive, readBridgeStatus, readPid } from "./status.js";

export async function canConnectLocalPort(port: number, host = WS_DEFAULT_HOST, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve(true);
    });
    socket.once("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

export async function isBridgeHealthy(configDir?: string): Promise<boolean> {
  const status = await readBridgeStatus(configDir);
  const pid = status?.pid ?? (await readPid(configDir));
  if (!pid || !isPidAlive(pid)) {
    return false;
  }
  if (!status) {
    return false;
  }
  return canConnectLocalPort(status.wsPort, status.wsHost);
}
