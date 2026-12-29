import { mkdir, writeFile, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  getInstallDir,
  LAUNCHD_LABEL,
  PRODUCT_DISPLAY_NAME,
  SERVICE_NAME,
  WINDOWS_TASK_NAME,
} from "@grok-edge-mcp/shared/node";

export interface ServicePaths {
  nodePath: string;
  cliPath: string;
  installDir: string;
}

function run(command: string, args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

export function systemdUnitPath(homedir = os.homedir()): string {
  return path.join(homedir, ".config", "systemd", "user", `${SERVICE_NAME}.service`);
}

export function launchdPlistPath(homedir = os.homedir()): string {
  return path.join(homedir, "Library", "LaunchAgents", `${LAUNCHD_LABEL}.plist`);
}

export function linuxAutostartPath(homedir = os.homedir()): string {
  return path.join(homedir, ".config", "autostart", `${SERVICE_NAME}.desktop`);
}

export function renderSystemdUnit(paths: ServicePaths): string {
  return `[Unit]
Description=${PRODUCT_DISPLAY_NAME}
After=network.target

[Service]
Type=simple
WorkingDirectory=${paths.installDir}
ExecStart="${paths.nodePath}" "${paths.cliPath}" start
Restart=always
RestartSec=2
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
`;
}

export function renderLaunchdPlist(paths: ServicePaths): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LAUNCHD_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${paths.nodePath}</string>
    <string>${paths.cliPath}</string>
    <string>start</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${paths.installDir}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
`;
}

export function renderLinuxAutostart(paths: ServicePaths): string {
  return `[Desktop Entry]
Type=Application
Name=${PRODUCT_DISPLAY_NAME}
Comment=Keep the local Edge MCP bridge running
Exec="${paths.nodePath}" "${paths.cliPath}" ensure
X-GNOME-Autostart-enabled=true
`;
}

export async function installUserService(paths: ServicePaths = defaultServicePaths()): Promise<string> {
  if (process.platform === "linux") {
    const unit = systemdUnitPath();
    await mkdir(path.dirname(unit), { recursive: true });
    await writeFile(unit, renderSystemdUnit(paths), "utf8");
    const autostart = linuxAutostartPath();
    await mkdir(path.dirname(autostart), { recursive: true });
    await writeFile(autostart, renderLinuxAutostart(paths), "utf8");
    const reload = run("systemctl", ["--user", "daemon-reload"]);
    if (reload.ok) {
      run("systemctl", ["--user", "enable", "--now", `${SERVICE_NAME}.service`]);
      return "systemd-user";
    }
    return "xdg-autostart";
  }

  if (process.platform === "darwin") {
    const plist = launchdPlistPath();
    await mkdir(path.dirname(plist), { recursive: true });
    await writeFile(plist, renderLaunchdPlist(paths), "utf8");
    run("launchctl", ["unload", plist]);
    run("launchctl", ["load", "-w", plist]);
    return "launchd";
  }

  const command = `"${paths.nodePath}" "${paths.cliPath}" start`;
  run("schtasks", [
    "/Create",
    "/TN",
    WINDOWS_TASK_NAME,
    "/SC",
    "ONLOGON",
    "/RL",
    "LIMITED",
    "/TR",
    command,
    "/F",
  ]);
  run("schtasks", ["/Run", "/TN", WINDOWS_TASK_NAME]);
  return "task-scheduler";
}

export async function uninstallUserService(): Promise<void> {
  if (process.platform === "linux") {
    run("systemctl", ["--user", "disable", "--now", `${SERVICE_NAME}.service`]);
    const unit = systemdUnitPath();
    if (existsSync(unit)) {
      await unlink(unit);
    }
    run("systemctl", ["--user", "daemon-reload"]);
    const autostart = linuxAutostartPath();
    if (existsSync(autostart)) {
      await unlink(autostart);
    }
    return;
  }

  if (process.platform === "darwin") {
    const plist = launchdPlistPath();
    if (existsSync(plist)) {
      run("launchctl", ["unload", plist]);
      await unlink(plist);
    }
    return;
  }

  run("schtasks", ["/End", "/TN", WINDOWS_TASK_NAME]);
  run("schtasks", ["/Delete", "/TN", WINDOWS_TASK_NAME, "/F"]);
}

export async function startUserService(): Promise<boolean> {
  if (process.platform === "linux") {
    return run("systemctl", ["--user", "start", `${SERVICE_NAME}.service`]).ok;
  }
  if (process.platform === "darwin") {
    return run("launchctl", ["start", LAUNCHD_LABEL]).ok;
  }
  return run("schtasks", ["/Run", "/TN", WINDOWS_TASK_NAME]).ok;
}

function defaultServicePaths(): ServicePaths {
  const installDir = getInstallDir();
  return {
    installDir,
    nodePath: process.execPath,
    cliPath: path.join(installDir, "cli.mjs"),
  };
}
