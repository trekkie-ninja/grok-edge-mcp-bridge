import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const svgPath = path.join(root, "assets", "grok-icon.svg");
const sizes = [16, 32, 48, 128];
const outputs = [
  path.join(root, "assets", "icons"),
  path.join(root, "packages", "extension", "assets", "icons"),
];

const svg = await readFile(svgPath);

for (const dir of outputs) {
  await mkdir(dir, { recursive: true });
}

for (const size of sizes) {
  const png = await sharp(svg, { density: 384 })
    .resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  for (const dir of outputs) {
    await writeFile(path.join(dir, `icon${size}.png`), png);
  }
}

await copyFile(svgPath, path.join(root, "packages", "extension", "assets", "grok-icon.svg"));
console.log(`Generated Grok icons at ${sizes.join(", ")} px`);
