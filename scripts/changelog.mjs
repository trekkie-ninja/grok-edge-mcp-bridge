import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const tag = process.env.GITHUB_REF_NAME || `v${version}`;

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

let previous = "";
try {
  previous = git(["describe", "--tags", "--abbrev=0", `${tag}^`]);
} catch {
  previous = "";
}

const range = previous ? `${previous}..HEAD` : "HEAD";
const log = git(["log", range, "--pretty=format:- %s (%h)"]);
const body = `# ${tag}

${log || "- No commits found for this release."}
`;

const out = path.join(root, "dist", "CHANGELOG.release.md");
writeFileSync(out, body);
if (process.argv.includes("--write")) {
  const changelogPath = path.join(root, "CHANGELOG.md");
  let existing = "";
  try {
    existing = readFileSync(changelogPath, "utf8");
  } catch {
    existing = "# Changelog\n";
  }
  const rest = existing.replace(/^# Changelog\n*/, "");
  writeFileSync(changelogPath, `# Changelog\n\n${body}\n${rest}`);
}
console.log(body);
