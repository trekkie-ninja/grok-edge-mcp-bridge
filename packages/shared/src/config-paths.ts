import os from "node:os";
import path from "node:path";
import { PRODUCT_NAME } from "./constants.js";

export interface ConfigPathOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  homedir?: string;
}

export function getConfigDir(options: ConfigPathOptions = {}): string {
  const env = options.env ?? process.env;
  if (env.GROK_EDGE_MCP_HOME && env.GROK_EDGE_MCP_HOME.trim() !== "") {
    return path.resolve(env.GROK_EDGE_MCP_HOME);
  }

  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();
  const pathApi = platform === "win32" ? path.win32 : path.posix;

  if (platform === "win32") {
    const appData =
      env.APPDATA && env.APPDATA.trim() !== "" ? env.APPDATA : pathApi.join(homedir, "AppData", "Roaming");
    return pathApi.join(appData, PRODUCT_NAME);
  }

  if (platform === "darwin") {
    return pathApi.join(homedir, "Library", "Application Support", PRODUCT_NAME);
  }

  const xdg =
    env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim() !== ""
      ? env.XDG_CONFIG_HOME
      : pathApi.join(homedir, ".config");
  return pathApi.join(xdg, PRODUCT_NAME);
}

export function getConfigFilePath(options: ConfigPathOptions = {}): string {
  return path.join(getConfigDir(options), "config.json");
}

export function getAuditLogPath(options: ConfigPathOptions = {}): string {
  return path.join(getConfigDir(options), "audit.log");
}

export function getPidFilePath(options: ConfigPathOptions = {}): string {
  return path.join(getConfigDir(options), "bridge.pid");
}

export function getStatusFilePath(options: ConfigPathOptions = {}): string {
  return path.join(getConfigDir(options), "status.json");
}

export function getInstallDir(options: ConfigPathOptions = {}): string {
  const env = options.env ?? process.env;
  if (env.GROK_EDGE_MCP_INSTALL && env.GROK_EDGE_MCP_INSTALL.trim() !== "") {
    return path.resolve(env.GROK_EDGE_MCP_INSTALL);
  }

  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();
  const pathApi = platform === "win32" ? path.win32 : path.posix;

  if (platform === "win32") {
    const localAppData =
      env.LOCALAPPDATA && env.LOCALAPPDATA.trim() !== ""
        ? env.LOCALAPPDATA
        : pathApi.join(homedir, "AppData", "Local");
    return pathApi.join(localAppData, PRODUCT_NAME);
  }

  if (platform === "darwin") {
    return pathApi.join(homedir, "Library", "Application Support", PRODUCT_NAME, "app");
  }

  const xdgData =
    env.XDG_DATA_HOME && env.XDG_DATA_HOME.trim() !== ""
      ? env.XDG_DATA_HOME
      : pathApi.join(homedir, ".local", "share");
  return pathApi.join(xdgData, PRODUCT_NAME);
}
