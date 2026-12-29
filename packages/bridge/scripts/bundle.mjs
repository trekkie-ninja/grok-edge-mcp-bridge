import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "dist", "bundle");

await mkdir(outdir, { recursive: true });

const shared = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  sourcemap: false,
  banner: {
    js: "import { createRequire as __grokCreateRequire } from 'node:module'; const require = __grokCreateRequire(import.meta.url);",
  },
};

await esbuild.build({
  ...shared,
  entryPoints: [path.join(root, "src", "cli.ts")],
  outfile: path.join(outdir, "cli.mjs"),
});

await esbuild.build({
  ...shared,
  entryPoints: [path.join(root, "src", "native-host-entry.ts")],
  outfile: path.join(outdir, "native-host.mjs"),
  banner: {
    js: "import { createRequire as __grokCreateRequire } from 'node:module'; const require = __grokCreateRequire(import.meta.url);\n",
  },
});

console.log(`Bundled bridge runtime at ${outdir}`);
