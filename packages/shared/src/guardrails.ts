import { isMutatingTool, isReadTool, isToolName } from "./tools.js";
import type { ToolName } from "./constants.js";

export interface GuardrailState {
  readOnly: boolean;
  noSubmit: boolean;
}

export interface GuardrailDecision {
  allowed: boolean;
  reason: string;
}

export interface ClickTargetInfo {
  tagName?: string;
  type?: string;
  insideForm?: boolean;
  role?: string;
  text?: string;
}

export function resolveGuardrails(
  globalState: GuardrailState,
  tabOverride?: Partial<GuardrailState>,
): GuardrailState {
  return {
    readOnly: tabOverride?.readOnly ?? globalState.readOnly,
    noSubmit: tabOverride?.noSubmit ?? globalState.noSubmit,
  };
}

export function evaluateToolGuardrails(tool: string, state: GuardrailState): GuardrailDecision {
  if (!isToolName(tool)) {
    return { allowed: false, reason: `Unknown tool '${tool}'.` };
  }
  if (state.readOnly && isMutatingTool(tool)) {
    return {
      allowed: false,
      reason: `Read-only mode is enabled; mutating tool '${tool}' is blocked. Disable read-only for this tab or globally to allow interaction.`,
    };
  }
  if (state.readOnly && !isReadTool(tool)) {
    return {
      allowed: false,
      reason: `Read-only mode is enabled; tool '${tool}' is blocked.`,
    };
  }
  return { allowed: true, reason: "allowed" };
}

export function isSubmitControl(target: ClickTargetInfo | null | undefined): boolean {
  if (!target) {
    return false;
  }
  const tag = (target.tagName ?? "").toLowerCase();
  const type = (target.type ?? "").toLowerCase();
  const role = (target.role ?? "").toLowerCase();
  const text = (target.text ?? "").trim().toLowerCase();

  if (tag === "input" && (type === "submit" || type === "image")) {
    return true;
  }
  if (tag === "button") {
    if (type === "button" || type === "reset") {
      return false;
    }
    if (type === "submit" || type === "") {
      return Boolean(target.insideForm) || type === "submit";
    }
  }
  if (role === "button" && (text === "submit" || text === "send" || text === "pay" || text === "confirm")) {
    return Boolean(target.insideForm);
  }
  return false;
}

export function evaluateClickGuardrails(
  state: GuardrailState,
  target: ClickTargetInfo,
): GuardrailDecision {
  const toolDecision = evaluateToolGuardrails("click", state);
  if (!toolDecision.allowed) {
    return toolDecision;
  }
  if (state.noSubmit && isSubmitControl(target)) {
    return {
      allowed: false,
      reason:
        "No-submit guard is enabled; clicks on submit controls are blocked. Disable the no-submit guard for this tab to allow form submission.",
    };
  }
  return { allowed: true, reason: "allowed" };
}

export function evaluateKeyGuardrails(
  state: GuardrailState,
  key: string,
  activeInForm: boolean,
): GuardrailDecision {
  const toolDecision = evaluateToolGuardrails("press_key", state);
  if (!toolDecision.allowed) {
    return toolDecision;
  }
  if (state.noSubmit && activeInForm && key === "Enter") {
    return {
      allowed: false,
      reason:
        "No-submit guard is enabled; Enter inside a form is blocked because it can submit the form.",
    };
  }
  return { allowed: true, reason: "allowed" };
}

export function mutatingToolsBlockedByReadOnly(): ToolName[] {
  return ["navigate_tab", "click", "type_text", "select_option", "press_key"];
}
