import type { AgentConfig, RunHalt } from "../model.js";
import { type AskHuman, runGuardrail } from "./guardrail.js";

/**
 * Step 1: handles an incoming query, and turns any problem into a halt (or null to carry on).
 * - 1.1 accept: the query must not be empty once trimmed
 * - 1.2 query guardrail (`config.guardrails.query`): should we handle this request at all? It sees the trimmed query.
 *
 * `onAskHumanNeeded` is called when the guardrail answers `ask` (e.g. LangGraph's `interrupt`).
 */
export async function handleQuery<S>(
    config: Pick<AgentConfig<S>, "guardrails">,
    query: string,
    onAskHumanNeeded: AskHuman,
): Promise<RunHalt | null> {
    const trimmed = query.trim();
    if (!trimmed) return { step: "query", reason: "Query is empty" };
    const guard = config.guardrails?.query;
    if (!guard) return null;
    return runGuardrail("query", trimmed, () => guard(trimmed), onAskHumanNeeded);
}
