import { mkdir, copyFile, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const dist = path.join(root, "dist");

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

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crc]);
}

function createPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      const edge = x < 2 || y < 2 || x >= size - 2 || y >= size - 2;
      raw[i] = edge ? 15 : 20;
      raw[i + 1] = edge ? 118 : 184;
      raw[i + 2] = edge ? 110 : 166;
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

await mkdir(path.join(dist, "icons"), { recursive: true });

await esbuild.build({
  entryPoints: [path.join(src, "background.ts")],
  outfile: path.join(dist, "background.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome116",
  sourcemap: true,
});

await esbuild.build({
  entryPoints: [path.join(src, "content.ts")],
  outfile: path.join(dist, "content.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome116",
  sourcemap: true,
});

await esbuild.build({
  entryPoints: [path.join(src, "popup.ts"), path.join(src, "sidepanel.ts")],
  outdir: dist,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome116",
  sourcemap: true,
});

for (const file of ["manifest.json", "popup.html", "sidepanel.html", "ui.css"]) {
  await copyFile(path.join(src, file), path.join(dist, file));
}

for (const size of [16, 48, 128]) {
  await writeFile(path.join(dist, "icons", `icon${size}.png`), createPng(size));
}

const manifest = JSON.parse(await readFile(path.join(dist, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3) {
  throw new Error("Extension manifest must be MV3.");
}

console.log(`Built unpacked Edge extension at ${dist}`);
