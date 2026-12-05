import type { ToolResult } from "../models/tools.js";

// owned by the core: the only place state changes
export function applyResult<S>(state: S, result: ToolResult<S>): S {
  switch (result.status) {
    case "failed": return state;
    case "success:patch": return { ...state, ...result.value };
    case "success:update": return { ...state, ...result.apply(state) };
    case "success:replace": return result.value;
  }
}