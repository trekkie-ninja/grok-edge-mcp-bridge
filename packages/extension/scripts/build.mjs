import { mkdir, copyFile, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const assets = path.join(root, "assets");
const dist = path.join(root, "dist");
const iconSizes = [16, 32, 48, 128];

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
  entryPoints: [path.join(src, "popup.ts"), path.join(src, "sidepanel.ts"), path.join(src, "options.ts")],
  outdir: dist,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome116",
  sourcemap: true,
});

for (const file of ["manifest.json", "popup.html", "sidepanel.html", "options.html", "ui.css"]) {
  await copyFile(path.join(src, file), path.join(dist, file));
}

await copyFile(path.join(assets, "grok-icon.svg"), path.join(dist, "icons", "grok-icon.svg"));

const iconDir = path.join(assets, "icons");
const present = new Set(await readdir(iconDir));
for (const size of iconSizes) {
  const name = `icon${size}.png`;
  if (!present.has(name)) {
    throw new Error(`Missing generated icon ${name}. Run yarn generate:icons first.`);
  }
  await copyFile(path.join(iconDir, name), path.join(dist, "icons", name));
}

const manifest = JSON.parse(await readFile(path.join(dist, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3) {
  throw new Error("Extension manifest must be MV3.");
}

console.log(`Built unpacked Edge extension at ${dist}`);
