import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEntry } from "@grok-edge-mcp/shared";
import { restrictPathPermissions } from "./config.js";

export class AuditLog {
  private readonly entries: AuditEntry[] = [];

  constructor(
    private readonly filePath: string,
    private readonly memoryLimit = 200,
  ) {}

  async init(): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await readFile(this.filePath, "utf8");
      for (const line of raw.split("\n")) {
        if (!line.trim()) {
          continue;
        }
        this.entries.push(JSON.parse(line) as AuditEntry);
      }
      if (this.entries.length > this.memoryLimit) {
        this.entries.splice(0, this.entries.length - this.memoryLimit);
      }
    } catch {
      // First run: the log file does not exist yet.
    }
  }

  async record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
    if (this.entries.length > this.memoryLimit) {
      this.entries.shift();
    }
    await appendFile(this.filePath, `${JSON.stringify(entry)}\n`, { encoding: "utf8", mode: 0o600 });
    await restrictPathPermissions(this.filePath, 0o600);
  }

  recent(limit = 50): AuditEntry[] {
    return this.entries.slice(-limit).reverse();
  }
}
