import { ALL_TOOLS, MUTATING_TOOLS, READ_TOOLS, type ToolName } from "./constants.js";

const READ_SET = new Set<string>(READ_TOOLS);
const MUTATING_SET = new Set<string>(MUTATING_TOOLS);
const ALL_SET = new Set<string>(ALL_TOOLS);

export function isToolName(value: string): value is ToolName {
  return ALL_SET.has(value);
}

export function isReadTool(value: string): boolean {
  return READ_SET.has(value);
}

export function isMutatingTool(value: string): boolean {
  return MUTATING_SET.has(value);
}

export function toolRequiresTab(tool: ToolName): boolean {
  return tool !== "list_attached_tabs";
}
