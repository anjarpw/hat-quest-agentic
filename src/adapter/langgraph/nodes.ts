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

// One node per step of the loop; step 2 is split into adjustHat (2.1/2.2) and loadHatTools (2.3),
// step 3 into prepareLlm (once per turn) and llm (one attempt; loops on itself to retry an invalid reply),
// step 4 into preToolGuardrail (4.1), invokeTools (4.2), postToolGuardrail (4.3) and mergeResults (4.4).
// Other sub-steps (guardrails, limits, etc.) live inside their node.

/** True when the last model turn answered in plain text (no tool calls), i.e. the model is done. */
export const answered = <S>(state: LoopState<S>) => state.calls.length === 0;

/** Step 1: Query. 1.1 accept, 1.2 query guardrail. */
export async function acceptQuery<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const halt = await handleQuery(config, state.query, askHuman);
    if (halt) return { halt };
    const query = state.query.trim();

    return { query, halt: null, messages: [new HumanMessage(query)] };
}

/** Step 2.1/2.2: Adjust hat. Check the requested change, then the hat guardrail. */
export async function adjustHat<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const { validHats: hats, halt } = await ensureHats(config, state.data, state.hats, state.requestedHats, askHuman);
    if (halt) return { requestedHats: null, halt };

    return { hats, requestedHats: null };
}

/** Step 2.3: Load tools and contexts for the worn hats. Reloaded every pass: contexts depend on state. */
export async function loadHatTools<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const loaded = await loadTools(config, state.hats, state.data);
    if (!loaded.areToolsLoadedSuccessfully) return { halt: loaded.halt };

    return { activeTools: loaded.tools, contexts: loaded.context };
}

/** Tools offered to the model: business tools of the worn hats, then control flow tools. */
const toolSpecs = <S>({ config, controlFlowSpecs }: NodeContext<S>, state: LoopState<S>): ModelToolSpec[] => [
    ...state.activeTools.map((name) => {
        const t = config.tools[name]!;
        return { name, description: t.description, schema: t.jsonSchema ?? t.schema };
    }),
    ...controlFlowSpecs,
];

/** Step 3 setup: once per turn, before the first attempt. Counts the turn and starts its attempts at zero. */
export async function prepareLlm<S>({ options }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    if (!options.model) return { halt: { step: "llm", reason: "No model configured" } };

    return { steps: state.steps + 1, failedAttempts: 0 };
}

/**
 * Step 3: LLM, one attempt. 3.1 decide quest / change hat / propose complete, 3.2 pick tools and arguments.
 * An invalid reply raises `failedAttempts` and the node runs again (up to `maxSchemaRetries` retries).
 */
export async function llm<S>(ctx: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const { config, options } = ctx;
    const model = options.model!; // checked in prepareLlm
    const costOf = options.costOf ?? tokenCost;
    const maxRetries = config.limits?.maxSchemaRetries ?? 2;
    const attempt = state.failedAttempts + 1;

    const bound = model.bindTools(toolSpecs(ctx, state));
    // Rebuilt every attempt from current state; not persisted in `messages`.
    const system = new SystemMessage(createSystemPrompt(config, state));

    let reply: ModelReply;
    try {
        reply = (await bound.invoke([system, ...state.messages])) as ModelReply;
        console.log("REPLY", reply)
    } catch (err) {
        return { halt: { step: "llm", reason: `Model call failed: ${errorText(err)}` } };
    }
    const cost = state.cost + costOf(reply);

    // 3.2 Check every picked call: known, available, arguments valid.
    const checked = checkCallsEligibility(config, state.activeTools, reply);
    const errors = checked.filter((c) => c.error).map((c) => `${c.name}: ${c.error}`);
    if (!errors.length) {
        const calls: InvokedCall[] = checked.map(({ id, name, args }) => ({ id, name, args, status: "unresolved" }));
        // No tool calls means the model has answered.
        const response = calls.length ? {} : { response: reply.text };
        return { messages: [reply], calls, cost, failedAttempts: 0, halt: null, ...response };
    }

    // Answer every call so the conversation stays well formed; the next attempt sees these errors.
    const messages: BaseMessage[] = [reply, ...checked.map((c) => new ToolMessage({
        tool_call_id: c.id, name: c.name, status: "error",
        content: c.error ?? "Not run: another call in this turn was invalid; send all calls again.",
    }))];
    if (attempt > maxRetries) {
        const reason = `Invalid tool call after ${attempt} attempt(s): ${errors.join("; ")}`;
        return { messages, calls: [], cost, failedAttempts: attempt, halt: { step: "llm", reason } };
    }
    return { messages, cost, failedAttempts: attempt };
}

// Step 4: Tool invocation, one node per sub-step. Only reached when the model picked calls.

/** The id a tool message answers: the call's own, or a stable stand-in. */
const callId = (calls: InvokedCall[], i: number) => calls[i]!.id ?? `call_${i}`;

/** Stops the run in step 4, still answering every call so the history stays well formed. Merges nothing. */
const haltCalls = <S>(calls: InvokedCall[], halt: RunHalt): LoopUpdate<S> => ({
    halt,
    results: [],
    messages: calls.map((c, i) => new ToolMessage({
        tool_call_id: callId(calls, i), name: c.name, status: "error",
        content: `Run stopped at ${halt.step}: ${halt.reason}`,
    })),
});

/** Step 4.1: Pre guardrails, one call at a time, before any tool runs. An `ask` resumes here, nothing has run yet. */
export async function preToolGuardrail<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const halt = await checkCallsBeforeInvocation(config, state.calls, state.data, askHuman);
    return halt ? haltCalls(state.calls, halt) : {};
}

/**
 * Step 4.2: Invoke the business tools in parallel, all against the state at the start of the turn.
 * A throw or timeout is a failed result: state unchanged, run continues. Results wait in `results`.
 */
export async function invokeTools<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    return { results: await invokeCalls(config, state.data, state.calls) };
}

/**
 * Step 4.3: Post guardrails: is each result safe to feed back to the LLM? A halt here merges nothing.
 * An `ask` resumes here: the tools are not run again.
 */
export async function postToolGuardrail<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const halt = await checkCallsAfterInvocation(config, state.calls, state.results, state.data, askHuman);
    return halt ? haltCalls(state.calls, halt) : {};
}

/** Step 4.4: Merge results into state one at a time, in call order, and answer every call. */
export async function mergeResults<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    const calls = state.calls;
    const merged = await mergeStateFromCallResults(config, state, calls, state.results);
    const outcomes = merged.outcomes;

    return {
        data: merged.data,
        checklist: merged.checklist,
        memory: merged.memory,
        requestedHats: merged.requestedHats,
        results: [],
        calls: calls.map((c, i) => ({ ...c, status: outcomes[i]!.status })),
        messages: calls.map((c, i) => new ToolMessage({
            tool_call_id: callId(calls, i), name: c.name, content: outcomes[i]!.content,
            status: outcomes[i]!.status === "failed" ? "error" : "success",
        })),
    };
}

/**
 * Step 5: Repeat. Checks the limits before another turn; hitting one halts the run.
 * Only reached after tool calls: a plain-text answer goes straight to step 6, so it is never thrown away.
 */
export async function repeat<S>({ config }: NodeContext<S>, state: LoopState<S>): Promise<LoopUpdate<S>> {
    if (state.halt) return {};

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
