import { type BaseMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import type { InvokedCall, ModelToolSpec, RunHalt } from "../../model.js";
import { errorText } from "../../helper/error.js";
import { checkCallsAfterInvocation, checkCallsBeforeInvocation, runGuardrail } from "../../helper/guardrail.js";
import { checkLimits } from "../../helper/limits.js";
import { ensureHats } from "../../helper/hat.js";
import { handleQuery } from "../../helper/query.js";
import { checkCallsEligibility } from "../../helper/call.js";
import { createSystemPrompt } from "../../helper/prompt.js";
import { invokeCalls, loadTools, mergeStateFromCallResults } from "../../helper/tool.js";
import type { LoopState, LoopUpdate } from "./state.js";
import { askHuman, type ModelReply, type NodeContext, tokenCost } from "./types.js";

// One node per step of the loop. Sub-steps (guardrails, loading, etc.) live inside the node.

/** True when the last model turn answered in plain text (no tool calls), i.e. the model is done. */
export const answered = <S>(state: LoopState<S>) => state.calls.length === 0;

/** Step 1: Query. 1.1 accept, 1.2 query guardrail. */
export async function acceptQuery<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const halt = await handleQuery(config, state.query, askHuman);
    if (halt) return { halt };
    const query = state.query.trim();

    return { query, halt: null, messages: [new HumanMessage(query)] };
}

/** Step 2: Adjust hat. 2.1 check requested change, 2.2 hat guardrail, 2.3 load tools and contexts. */
export async function adjustHat<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    // 2.1 check the requested change, 2.2 hat guardrail.
    const { validHats: hats, halt } = await ensureHats(config, state.data, state.hats, state.requestedHats, askHuman);
    if (halt) return { requestedHats: null, halt };

    // 2.3 Load tools and contexts for the worn hats. Reloaded every pass: contexts depend on state.
    const loaded = await loadTools(config, hats, state.data);
    if (!loaded.areToolsLoadedSuccessfully) return { requestedHats: null, halt: loaded.halt };

    return { hats, requestedHats: null, activeTools: loaded.tools, contexts: loaded.context };
}

/** Tools offered to the model: business tools of the worn hats, then control flow tools. */
const toolSpecs = <S>({ config, controlFlowSpecs }: NodeContext<S>, state: LoopState<S>): ModelToolSpec[] => [
    ...state.activeTools.map((name) => {
        const t = config.tools[name]!;
        return { name, description: t.description, schema: t.jsonSchema ?? t.schema };
    }),
    ...controlFlowSpecs,
];

/** Step 3: LLM. 3.1 decide quest / change hat / propose complete, 3.2 pick tools and arguments. */
export async function llm<S>(ctx: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const { config, options } = ctx;
    const model = options.model;
    if (!model) return { halt: { step: "llm", reason: "No model configured" } };
    const costOf = options.costOf ?? tokenCost;
    const maxRetries = config.limits?.maxSchemaRetries ?? 2;

    const bound = model.bindTools(toolSpecs(ctx, state));
    // Rebuilt every pass from current state; not persisted in `messages`.
    const system = new SystemMessage(createSystemPrompt(config, state));

    const added: BaseMessage[] = [];
    let cost = state.cost;
    const steps = state.steps + 1;

    for (let attempt = 1; ; attempt++) {
        let reply: ModelReply;
        try {
            reply = (await bound.invoke([system, ...state.messages, ...added])) as ModelReply;
        } catch (err) {
            return { messages: added, cost, steps, halt: { step: "llm", reason: `Model call failed: ${errorText(err)}` } };
        }
        cost += costOf(reply);
        added.push(reply);

        // 3.2 Check every picked call: known, available, arguments valid.
        const checked = checkCallsEligibility(config, state.activeTools, reply);
        const errors = checked.filter((c) => c.error).map((c) => `${c.name}: ${c.error}`);
        if (!errors.length) {
            const calls: InvokedCall[] = checked.map(({ id, name, args }) => ({ id, name, args, status: "unresolved" }));
            // No tool calls means the model has answered.
            const response = calls.length ? {} : { response: reply.text };
            return { messages: added, calls, cost, steps, halt: null, ...response };
        }

        // Answer every call so the conversation stays well formed, then let the model retry.
        for (const c of checked) {
            const content = c.error ?? "Not run: another call in this turn was invalid; send all calls again.";
            added.push(new ToolMessage({ tool_call_id: c.id, name: c.name, content, status: "error" }));
        }
        if (attempt > maxRetries) {
            const reason = `Invalid tool call after ${attempt} attempt(s): ${errors.join("; ")}`;
            return { messages: added, calls: [], cost, steps, halt: { step: "llm", reason } };
        }
    }
}

/** Step 4: Tool invocation. 4.1 pre guardrail, 4.2 invoke, 4.3 post guardrail, 4.4 append result. */
export async function toolInvocation<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    if (state.halt || !state.calls.length) return {};
    const calls = state.calls;
    const callId = (i: number) => calls[i]!.id ?? `call_${i}`;

    /** Stops the run, still answering every call so the history stays well formed. */
    const halted = (halt: RunHalt): LoopUpdate<S> => ({
        halt,
        messages: calls.map((c, i) => new ToolMessage({
            tool_call_id: callId(i), name: c.name, status: "error",
            content: `Run stopped at ${halt.step}: ${halt.reason}`,
        })),
    });

    // 4.1 Pre guardrails, one call at a time, before anything runs (an `ask` re-runs only guardrails).
    const preHalt = await checkCallsBeforeInvocation(config, calls, state.data, askHuman);
    if (preHalt) return halted(preHalt);

    // 4.2 Invoke the business tools in parallel, all against the state at the start of the turn.
    // A throw or timeout is a failed result: state unchanged, run continues.
    const results = await invokeCalls(config, state.data, calls);

    // 4.3 Post guardrails: is each result safe to feed back to the LLM? A halt here merges nothing.
    const postHalt = await checkCallsAfterInvocation(config, calls, results, state.data, askHuman);
    if (postHalt) return halted(postHalt);

    // 4.4 Merge results into state one at a time, in call order, and answer every call.
    const merged = await mergeStateFromCallResults(config, state, calls, results);
    const outcomes = merged.outcomes;

    return {
        data: merged.data,
        checklist: merged.checklist,
        memory: merged.memory,
        requestedHats: merged.requestedHats,
        calls: calls.map((c, i) => ({ ...c, status: outcomes[i]!.status })),
        messages: calls.map((c, i) => new ToolMessage({
            tool_call_id: callId(i), name: c.name, content: outcomes[i]!.content,
            status: outcomes[i]!.status === "failed" ? "error" : "success",
        })),
    };
}

/**
 * Step 5: Repeat. Checks the limits before another turn; hitting one halts the run.
 * Limits are only checked when the loop would continue: a finished answer is never thrown away.
 */
export async function repeat<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    if (state.halt || answered(state)) return {};

    const halt = checkLimits(config.limits, {
        steps: state.steps,
        elapsedMs: Date.now() - state.startedAt,
        cost: state.cost,
    });
    return halt ? { halt } : {};
}

/** Step 6: Prepare response. 6.1 output guardrail, 6.2 return. */
export async function prepareResponse<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    // A halted run has no answer to show.
    if (state.halt) return { response: "" };

    // 6.1 Output guardrail: is this answer safe to show the user?
    const response = state.response ?? "";
    const guard = config.guardrails?.output;
    const halt = guard ? await runGuardrail("output", response, () => guard(response, state.data), askHuman) : null;
    if (halt) return { halt, response: "" };

    // 6.2 Return: the response (and the run state) is the graph's final state.
    return { response };
}
