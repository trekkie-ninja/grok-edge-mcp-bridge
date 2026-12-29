import { rm } from "node:fs/promises";
import path from "node:path";

const roots = [
  "packages/shared/dist",
  "packages/bridge/dist",
  "packages/extension/dist",
  "coverage",
  "dist",
];

for (const rel of roots) {
  await rm(path.resolve(rel), { recursive: true, force: true });
}
