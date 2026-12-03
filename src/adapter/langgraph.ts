import { type BaseMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import {
    Annotation,
    type BaseCheckpointSaver,
    END,
    interrupt,
    messagesStateReducer,
    START,
    StateGraph,
} from "@langchain/langgraph";
import type {
    AgentConfig,
    GuardrailVerdict,
    HumanDecision,
    InvokedCall,
    Memory,
    ModelToolSpec,
    RunHalt,
    ToolResult,
} from "../model.js";
import { errorText } from "../helper/error.js";
import { type AskHuman, type GuardrailInterrupt, runGuardrail } from "../helper/guardrail.js";
import { checkLimits } from "../helper/limits.js";
import { ensureHats } from "../helper/hat.js";
import { handleQuery } from "../helper/query.js";
import { checkCalls, type ToolCallReply } from "../helper/call.js";
import { createControlFlowSpecs } from "../helper/controlFlow.js";
import { createSystemPrompt } from "../helper/prompt.js";
import { loadTools } from "../helper/tool.js";

/** The bit of a LangChain chat model the loop needs (e.g. `ChatAnthropic`, `ChatOpenAI`). */
export interface ToolCallingModel {
    bindTools(tools: ModelToolSpec[]): { invoke(messages: BaseMessage[]): Promise<BaseMessage> };
}

/** The fields of an AI message the loop reads. */
type ModelReply = BaseMessage & ToolCallReply & {
    usage_metadata?: { total_tokens?: number };
};

/** Default cost of one model reply: its total token count, if the provider reports it. */
const tokenCost = (reply: BaseMessage) => (reply as ModelReply).usage_metadata?.total_tokens ?? 0;

export interface LangraphProcessOptions {
    /** Required for `ask` verdicts: pausing and resuming a run needs a checkpointer. */
    checkpointer?: BaseCheckpointSaver;
    /** Chat model used in step 3. Without one the run halts at step "llm". */
    model?: ToolCallingModel;
    /** Cost of one model reply, added up for the `maxCost` limit. Defaults to its total tokens. */
    costOf?: (reply: BaseMessage) => number;
}

/** `ask` verdicts pause the run via `interrupt`; the resume value is a `HumanDecision`. */
const askHuman: AskHuman = (payload) => interrupt<GuardrailInterrupt, HumanDecision>(payload);

/**
 * `runGuardrail` wired to LangGraph's `interrupt`.
 * Note: on resume LangGraph re-runs the whole node, so the guardrail is called again;
 * guardrails should be side-effect free.
 */
const guardrail = <T>(step: string, subject: T, check: (() => Promise<GuardrailVerdict>) | undefined) =>
    runGuardrail<T>(step, subject, check, askHuman);

/** Builds the compiled LangGraph process for the given config. */
export function generateLangraphProcess<S>(config: AgentConfig<S>, options: LangraphProcessOptions = {}) {

    /** Run state flowing through the graph; fields are filled in as nodes are implemented. */
    const LoopState = Annotation.Root({
        // Persisted run state (mirrors RunState<S>, minus lastCalls).
        hats: Annotation<string[]>({ reducer: (_, next) => next, default: () => [...config.initialHats] }),
        data: Annotation<S>({ reducer: (_, next) => next, default: () => structuredClone(config.defaultSessionState) }),
        checklist: Annotation<Record<string, boolean>>({
            reducer: (prev, next) => ({ ...prev, ...next }),
            default: () => Object.fromEntries(Object.keys(config.quests).map((q) => [q, false])),
        }),
        memory: Annotation<Memory>({
            reducer: (prev:  Memory, next:  Memory) => {
                const merged = { ...prev };
                for (const [key, notes] of Object.entries(next)) {
                    const oldNotes = merged[key] || []
                    merged[key]  = [...oldNotes, ...notes]
                }
                return merged;
            },
            default: () => ({}),
        }),

        // Request and response.
        query: Annotation<string>,
        response: Annotation<string>,
        /** Set when a step (validation, guardrail, limit) stops the run early; the graph then ends. */
        halt: Annotation<RunHalt | null>({ reducer: (_, next) => next, default: () => null }),

        // Within-run channels, not part of RunState.
        /**
         * Hats waiting to be checked in step 2 (set by `changeHats`); null when no change is pending.
         * Starts as the initial hats so they go through the same check and guardrail.
         */
        requestedHats: Annotation<string[] | null>({ reducer: (_, next) => next, default: () => [...config.initialHats] }),
        /** Business process tools available for the worn hats (step 2.3). */
        activeTools: Annotation<string[]>({ reducer: (_, next) => next, default: () => [] }),
        /** Context text loaded for the worn hats (step 2.3). */
        contexts: Annotation<string[]>({ reducer: (_, next) => next, default: () => [] }),
        messages: Annotation<BaseMessage[]>({ reducer: messagesStateReducer, default: () => [] }),
        /** Calls picked in step 3 and their outcomes from step 4. */
        calls: Annotation<InvokedCall[]>({ reducer: (_, next) => next, default: () => [] }),

        // Counters for the step 5 limits.
        steps: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
        startedAt: Annotation<number>({ reducer: (_, next) => next, default: () => Date.now() }),
        cost: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
    });

    type LoopStateType = typeof LoopState.State;

    // One node per step of the loop. Sub-steps (guardrails, loading, etc.) live inside the node.

    /** Step 1: Query. 1.1 accept, 1.2 query guardrail. */
    const acceptQuery = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        const halt = await handleQuery(config, state.query, askHuman);
        if (halt) return { halt };
        const query = state.query.trim();

        return { query, halt: null, messages: [new HumanMessage(query)] };
    };

    /** After step 1: stop if the query was not accepted. */
    const routeAfterAcceptQuery = (state: LoopStateType): "adjustHat" | "prepareResponse" =>
        state.halt ? "prepareResponse" : "adjustHat";

    /** Step 2: Adjust hat. 2.1 check requested change, 2.2 hat guardrail, 2.3 load tools and contexts. */
    const adjustHat = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        // 2.1 check the requested change, 2.2 hat guardrail.
        const { validHats: hats, halt } = await ensureHats(config, state.data, state.hats, state.requestedHats, askHuman);
        if (halt) return { requestedHats: null, halt };

        // 2.3 Load tools and contexts for the worn hats. Reloaded every pass: contexts depend on state.
        const loaded = await loadTools(config, hats, state.data);
        if (!loaded.areToolsLoadedSuccessfully) return { requestedHats: null, halt: loaded.halt };

        return { hats, requestedHats: null, activeTools: loaded.tools, contexts: loaded.context };
    };

    /** After step 2: stop if the hat change was refused or loading failed. */
    const routeAfterAdjustHat = (state: LoopStateType): "llm" | "prepareResponse" =>
        state.halt ? "prepareResponse" : "llm";

    // ---- Step 3 helpers -------------------------------------------------------

    const controlFlowSpecs = createControlFlowSpecs(config);

    /** Tools offered to the model: business tools of the worn hats, then control flow tools. */
    const toolSpecs = (state: LoopStateType): ModelToolSpec[] => [
        ...state.activeTools.map((name) => {
            const t = config.tools[name]!;
            return { name, description: t.description, schema: t.jsonSchema ?? t.schema };
        }),
        ...controlFlowSpecs,
    ];

    /** Step 3: LLM. 3.1 decide quest / change hat / propose complete, 3.2 pick tools and arguments. */
    const llm = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        const model = options.model;
        if (!model) return { halt: { step: "llm", reason: "No model configured" } };
        const costOf = options.costOf ?? tokenCost;
        const maxRetries = config.limits?.maxSchemaRetries ?? 2;

        const bound = model.bindTools(toolSpecs(state));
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
            const checked = checkCalls(config, state.activeTools, reply);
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
    };

    // ---- Step 4 helpers -------------------------------------------------------

    type Outcome = { status: "succeeded" | "failed"; content: string };
    const ok = (content: string): Outcome => ({ status: "succeeded", content });
    const failed = (content: string): Outcome => ({ status: "failed", content });

    const json = (x: unknown) => {
        try {
            return JSON.stringify(x) ?? String(x);
        } catch {
            return String(x);
        }
    };

    /** The business tool behind a call, or undefined for a control flow call. */
    const businessTool = (name: string) =>
        controlFlowSpecs.some((s) => s.name === name) ? undefined : config.tools[name];

    const withTimeout = <T>(work: Promise<T>, ms: number | undefined, name: string): Promise<T> => {
        if (!ms) return work;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms} ms`)), ms);
        });
        return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
    };

    /** Step 4: Tool invocation. 4.1 pre guardrail, 4.2 invoke, 4.3 post guardrail, 4.4 append result. */
    const toolInvocation = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        if (state.halt || !state.calls.length) return {};
        const calls = state.calls;
        const guards = config.guardrails ?? {};
        const callId = (i: number) => calls[i]!.id ?? `call_${i}`;

        /** Stops the run, still answering every call so the history stays well formed. */
        const halted = (halt: RunHalt): Partial<LoopStateType> => ({
            halt,
            messages: calls.map((c, i) => new ToolMessage({
                tool_call_id: callId(i), name: c.name, status: "error",
                content: `Run stopped at ${halt.step}: ${halt.reason}`,
            })),
        });

        // 4.1 Pre guardrails, one call at a time, before anything runs (an `ask` re-runs only guardrails).
        for (const call of calls) {
            const tool = businessTool(call.name);
            const halt =
                (tool && await guardrail("preTool", call, tool.preTool && (() => tool.preTool!(call.args, state.data))))
                ?? await guardrail("preInvocation", call, guards.preInvocation && (() => guards.preInvocation!(call, state.data)));
            if (halt) return halted(halt);
        }

        // 4.2 Invoke the business tools in parallel, all against the state at the start of the turn.
        // A throw or timeout is a failed result: state unchanged, run continues.
        const results = await Promise.all(calls.map(async (call): Promise<ToolResult<S> | undefined> => {
            const tool = businessTool(call.name);
            if (!tool) return undefined;
            try {
                return await withTimeout(tool.fn(call.args, state.data), tool.timeoutMs, call.name);
            } catch (err) {
                return { status: "failed", reason: errorText(err) };
            }
        }));

        // 4.3 Post guardrails: is each result safe to feed back to the LLM? A halt here merges nothing.
        for (const [i, call] of calls.entries()) {
            const tool = businessTool(call.name);
            const result = results[i];
            if (!tool || !result) continue;
            const subject = { call, result };
            const halt =
                (await guardrail("postTool", subject, tool.postTool && (() => tool.postTool!(result, state.data))))
                ?? await guardrail("postInvocation", subject, guards.postInvocation && (() => guards.postInvocation!(call, result, state.data)));
            if (halt) return halted(halt);
        }

        // 4.4 Merge results into state one at a time, in call order, and answer every call.
        let data = state.data;
        const checklist: Record<string, boolean> = {};
        const remembered: Memory = {};
        let requestedHats: string[] | null = null;
        const outcomes: Outcome[] = [];

        for (const [i, call] of calls.entries()) {
            const result = results[i];
            const args = call.args as any;

            if (result) {
                switch (result.status) {
                    case "failed":
                        outcomes.push(failed(`Failed${result.reason ? `: ${result.reason}` : ""}`));
                        break;
                    case "patch":
                        data = { ...data, ...result.value };
                        outcomes.push(ok(`Succeeded: ${json(result.value)}`));
                        break;
                    case "update":
                        try {
                            const change = result.apply(data);
                            data = { ...data, ...change };
                            outcomes.push(ok(`Succeeded: ${json(change)}`));
                        } catch (err) {
                            outcomes.push(failed(`Failed to apply result: ${errorText(err)}`));
                        }
                        break;
                    case "replace":
                        data = result.value;
                        outcomes.push(ok("Succeeded: state replaced"));
                        break;
                    default:
                        outcomes.push(failed(`Unknown result status: ${json(result)}`));
                }
                continue;
            }

            switch (call.name) {
                case "changeHats":
                    // Checked (2.1) and guarded (2.2) in step 2 before the next LLM turn.
                    requestedHats = args.hats;
                    outcomes.push(ok(`Hat change to ${args.hats.join(", ")} requested; it takes effect on your next turn.`));
                    break;
                case "markQuestAsComplete": {
                    const name: string = args.quest;
                    const quest = config.quests[name]!;
                    const isDone = (q: string) => checklist[q] ?? state.checklist[q] ?? false;
                    const pending = quest.requires.filter((q) => !isDone(q));
                    if (pending.length) {
                        outcomes.push(failed(`Quest ${name} requires ${pending.join(", ")} to be complete first.`));
                        break;
                    }
                    let valid: boolean;
                    try {
                        valid = await quest.validate(data);
                    } catch (err) {
                        outcomes.push(failed(`Quest ${name} could not be validated: ${errorText(err)}`));
                        break;
                    }
                    if (valid) {
                        checklist[name] = true;
                        outcomes.push(ok(`Quest ${name} is complete.`));
                    } else {
                        outcomes.push(failed(`Quest ${name} is not done yet: ${quest.definitionOfDone.join("; ")}`));
                    }
                    break;
                }
                case "remember":
                    for (const key of args.keys as string[]) (remembered[key] ??= []).push(args.note);
                    outcomes.push(ok(`Remembered under ${args.keys.join(", ")}.`));
                    break;
                case "retrieve": {
                    const notes = Object.fromEntries((args.keys as string[]).map((k) =>
                        [k, [...(state.memory[k] ?? []), ...(remembered[k] ?? [])]]));
                    outcomes.push(ok(json(notes)));
                    break;
                }
                default:
                    outcomes.push(failed(`Unknown tool: ${call.name}`));
            }
        }

        return {
            data,
            checklist,
            memory: remembered,
            requestedHats,
            calls: calls.map((c, i) => ({ ...c, status: outcomes[i]!.status })),
            messages: calls.map((c, i) => new ToolMessage({
                tool_call_id: callId(i), name: c.name, content: outcomes[i]!.content,
                status: outcomes[i]!.status === "failed" ? "error" : "success",
            })),
        };
    };

    /** True when the last model turn answered in plain text (no tool calls), i.e. the model is done. */
    const answered = (state: LoopStateType) => state.calls.length === 0;

    /**
     * Step 5: Repeat. Checks the limits before another turn; hitting one halts the run.
     * Limits are only checked when the loop would continue: a finished answer is never thrown away.
     */
    const repeat = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        if (state.halt || answered(state)) return {};

        const halt = checkLimits(config.limits, {
            steps: state.steps,
            elapsedMs: Date.now() - state.startedAt,
            cost: state.cost,
        });
        return halt ? { halt } : {};
    };

    /**
     * Loop back to step 2 while the model keeps calling tools; stop on a halt or a plain-text answer.
     * The model is told to answer once it is finished (every quest done); the limits stop it otherwise.
     */
    const routeAfterRepeat = (state: LoopStateType): "adjustHat" | "prepareResponse" =>
        state.halt || answered(state) ? "prepareResponse" : "adjustHat";

    /** Step 6: Prepare response. 6.1 output guardrail, 6.2 return. */
    const prepareResponse = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {
        // A halted run has no answer to show.
        if (state.halt) return { response: "" };

        // 6.1 Output guardrail: is this answer safe to show the user?
        const response = state.response ?? "";
        const guard = config.guardrails?.output;
        const halt = await guardrail("output", response, guard && (() => guard(response, state.data)));
        if (halt) return { halt, response: "" };

        // 6.2 Return: the response (and the run state) is the graph's final state.
        return { response };
    };

    return new StateGraph(LoopState)
        .addNode("acceptQuery", acceptQuery)
        .addNode("adjustHat", adjustHat)
        .addNode("llm", llm)
        .addNode("toolInvocation", toolInvocation)
        .addNode("repeat", repeat)
        .addNode("prepareResponse", prepareResponse)
        .addEdge(START, "acceptQuery")
        .addConditionalEdges("acceptQuery", routeAfterAcceptQuery, ["adjustHat", "prepareResponse"])
        .addConditionalEdges("adjustHat", routeAfterAdjustHat, ["llm", "prepareResponse"])
        .addEdge("llm", "toolInvocation")
        .addEdge("toolInvocation", "repeat")
        .addConditionalEdges("repeat", routeAfterRepeat, ["adjustHat", "prepareResponse"])
        .addEdge("prepareResponse", END)
        .compile({ checkpointer: options.checkpointer });
}