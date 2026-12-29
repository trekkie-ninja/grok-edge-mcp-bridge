import { mkdir, readFile, readdir, writeFile, copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionDist = path.join(root, "packages", "extension", "dist");
const bundleDir = path.join(root, "packages", "bridge", "dist", "bundle");
const releaseDir = path.join(root, "dist", "release");
const version = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).version;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (Math.floor(date.getSeconds() / 2) & 0x1f);
  const dosDate = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

async function listFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, relative)));
    } else if (!entry.name.endsWith(".map")) {
      files.push({ relative, full });
    }
  }
  return files;
}

async function writeZip(zipPath, files) {
  const { dosTime, dosDate } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const file of files) {
    const data = await readFile(file.full);
    const compressed = deflateRawSync(data);
    const name = Buffer.from(file.relative.replaceAll("\\", "/"), "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, name, compressed]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  await writeFile(zipPath, Buffer.concat([...locals, centralDir, end]));
}

async function copyDir(from, to) {
  await mkdir(to, { recursive: true });
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await copyDir(src, dest);
    } else {
      await copyFile(src, dest);
    }
  }
}

await mkdir(path.join(root, "dist"), { recursive: true });
await mkdir(releaseDir, { recursive: true });

const extensionFiles = await listFiles(extensionDist);
const zipName = `grok-edge-mcp-bridge-extension-${version}.zip`;
await writeZip(path.join(root, "dist", zipName), extensionFiles);
await writeZip(path.join(releaseDir, zipName), extensionFiles);

await copyDir(extensionDist, path.join(releaseDir, "extension"));
await copyFile(path.join(bundleDir, "cli.mjs"), path.join(releaseDir, "cli.mjs"));
await copyFile(path.join(bundleDir, "native-host.mjs"), path.join(releaseDir, "native-host.mjs"));

const installSh = `#!/bin/sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
NODE=$(command -v node || true)
if [ -z "$NODE" ]; then
  echo "Node.js 20+ is required to install the local bridge."
  exit 1
fi
exec "$NODE" "$DIR/cli.mjs" install --from "$DIR"
`;
const uninstallSh = `#!/bin/sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
NODE=$(command -v node || true)
if [ -z "$NODE" ]; then
  echo "Node.js 20+ is required to uninstall the local bridge."
  exit 1
fi
exec "$NODE" "$DIR/cli.mjs" uninstall
`;

await writeFile(path.join(releaseDir, "install.sh"), installSh, { mode: 0o755 });
await writeFile(path.join(releaseDir, "uninstall.sh"), uninstallSh, { mode: 0o755 });
await writeFile(
  path.join(releaseDir, "Install Grok Edge MCP Bridge.command"),
  installSh,
  { mode: 0o755 },
);
await writeFile(
  path.join(releaseDir, "Uninstall Grok Edge MCP Bridge.command"),
  uninstallSh,
  { mode: 0o755 },
);
await writeFile(
  path.join(releaseDir, "Install Grok Edge MCP Bridge.bat"),
  `@echo off\r\nset DIR=%~dp0\r\nnode "%DIR%cli.mjs" install --from "%DIR%"\r\npause\r\n`,
);
await writeFile(
  path.join(releaseDir, "Uninstall Grok Edge MCP Bridge.bat"),
  `@echo off\r\nset DIR=%~dp0\r\nnode "%DIR%cli.mjs" uninstall\r\npause\r\n`,
);
await writeFile(
  path.join(releaseDir, "Install Grok Edge MCP Bridge.desktop"),
  `[Desktop Entry]
Type=Application
Name=Install Grok Edge MCP Bridge
Comment=Install the local bridge so the Edge extension can start it automatically
Exec=sh -c 'DIR="$(dirname "%k")"; sh "$DIR/install.sh"'
Terminal=true
Categories=Network;
`,
);
await writeFile(
  path.join(releaseDir, "Uninstall Grok Edge MCP Bridge.desktop"),
  `[Desktop Entry]
Type=Application
Name=Uninstall Grok Edge MCP Bridge
Comment=Remove the local bridge and native messaging host
Exec=sh -c 'DIR="$(dirname "%k")"; sh "$DIR/uninstall.sh"'
Terminal=true
Categories=Network;
`,
);

await copyFile(path.join(releaseDir, "install.sh"), path.join(root, "install.sh"));
await copyFile(path.join(releaseDir, "uninstall.sh"), path.join(root, "uninstall.sh"));

const zipStat = await stat(path.join(root, "dist", zipName));
console.log(`Packed ${zipName} (${zipStat.size} bytes) and release folder at ${releaseDir}`);
