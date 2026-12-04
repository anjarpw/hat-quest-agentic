import type { AgentConfig, GuardrailVerdict, HumanDecision, InvokedCall, RunHalt, ToolResult } from "../model.js";
import { businessTool } from "./controlFlow.js";
import { errorText } from "./error.js";

/** What is shown to the human when a guardrail answers `ask`. Answer with a `HumanDecision`. */
export interface GuardrailInterrupt {
    step: string;
    reason: string;
    /** What the guardrail was judging (the query, a tool call, a response...). */
    subject: unknown;
}

/** Asks a human to decide; e.g. LangGraph's `interrupt`, which pauses the run until resumed. */
export type AskHuman = (payload: GuardrailInterrupt) => HumanDecision | undefined | Promise<HumanDecision | undefined>;

/**
 * Runs one guardrail and turns its verdict into a halt (or null to carry on).
 * Callers skip this when no guardrail is configured (that means allow).
 * - throws: reject (fail closed)
 * - ask: hands the question to `ask`; carries on only if the human approves
 * - unknown verdict: reject
 *
 * `ask` may throw to pause the run (LangGraph's `interrupt` does); that error is not caught.
 */
export async function runGuardrail<T>(
    step: string,
    subject: T,
    check: (() => Promise<GuardrailVerdict>),
    ask: AskHuman,
): Promise<RunHalt | null> {

    let verdict: GuardrailVerdict;
    try {
        verdict = await check();
    } catch (err) {
        return { step, reason: `Guardrail failed: ${errorText(err)}` };
    }

    switch (verdict.verdict) {
        case "allow":
            return null;
        case "reject":
            return { step, reason: verdict.reason };
        case "ask": {
            const decision = await ask({ step, reason: verdict.reason, subject });
            if (decision?.approved === true) return null;
            return { step, reason: decision?.reason ?? `Not approved: ${verdict.reason}` };
        }
        default:
            return { step, reason: `Unknown guardrail verdict: ${JSON.stringify(verdict)}` };
    }
}

/**
 * Runs the pre guardrails for every call, one call at a time: the tool's `preTool` (business tools only),
 * then the global `preInvocation` (every call, control flow included, e.g. a hat change).
 * Returns the first halt, or null if every call may run.
 */
export async function checkCallsBeforeInvocation<S>(
    config: Pick<AgentConfig<S>, "tools" | "guardrails">,
    calls: InvokedCall[],
    data: S,
    ask: AskHuman,
): Promise<RunHalt | null> {
    const guards = config.guardrails ?? {};
    for (const call of calls) {
        const tool = businessTool(config, call.name);
        if (tool?.preTool) {
            const halt = await runGuardrail("preTool", call, () => tool.preTool!(call.args, data), ask);
            if (halt) return halt;
        }
        if (guards.preInvocation) {
            const halt = await runGuardrail("preInvocation", call, () => guards.preInvocation!(call, data), ask);
            if (halt) return halt;
        }
    }
    return null;
}

/**
 * Runs the post guardrails (tool's `postTool`, then global `postInvocation`) on every business tool result,
 * one call at a time. `results` lines up with `calls` by index, as `invokeCalls` returns it.
 * Returns the first halt, or null if every result may be merged. Control flow calls are skipped.
 */
export async function checkCallsAfterInvocation<S>(
    config: Pick<AgentConfig<S>, "tools" | "guardrails">,
    calls: InvokedCall[],
    results: (ToolResult<S> | undefined)[],
    data: S,
    ask: AskHuman,
): Promise<RunHalt | null> {
    const guards = config.guardrails ?? {};
    for (const [i, call] of calls.entries()) {
        const tool = businessTool(config, call.name);
        const result = results[i];
        if (!tool || !result) continue;
        const subject = { call, result };
        if (tool.postTool) {
            const halt = await runGuardrail("postTool", subject, () => tool.postTool!(result, data), ask);
            if (halt) return halt;
        }
        if (guards.postInvocation) {
            const halt = await runGuardrail("postInvocation", subject, () => guards.postInvocation!(call, result, data), ask);
            if (halt) return halt;
        }
    }
    return null;
}
