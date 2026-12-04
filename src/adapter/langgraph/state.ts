import type { BaseMessage } from "@langchain/core/messages";
import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import type { AgentConfig, InvokedCall, Memory, RunHalt, ToolResult } from "../../model.js";

/** Appends the notes of each key to the ones already stored. */
const mergeMemory = (prev: Memory, next: Memory): Memory => {
    const merged = { ...prev };
    for (const [key, notes] of Object.entries(next)) {
        merged[key] = [...(merged[key] ?? []), ...notes];
    }
    return merged;
};

/** Run state flowing through the graph: its channels, reducers and defaults. */
export const createLoopState = <S>(config: AgentConfig<S>) => Annotation.Root({
    // Persisted run state (mirrors RunState<S>, minus lastCalls).
    hats: Annotation<string[]>({ reducer: (_, next) => next, default: () => [...config.initialHats] }),
    data: Annotation<S>({ reducer: (_, next) => next, default: () => structuredClone(config.defaultSessionState) }),
    checklist: Annotation<Record<string, boolean>>({
        reducer: (prev, next) => ({ ...prev, ...next }),
        default: () => Object.fromEntries(Object.keys(config.quests).map((q) => [q, false])),
    }),
    memory: Annotation<Memory>({ reducer: mergeMemory, default: () => ({}) }),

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
    /**
     * Tool results from step 4.2, waiting for the post guardrails (4.3) and the merge (4.4); cleared by the merge.
     * One per call, `undefined` for control flow calls. An `update` result holds a function, so this channel
     * does not survive a checkpointer that serializes state (e.g. to a database) between 4.2 and 4.4.
     */
    results: Annotation<(ToolResult<S> | undefined)[]>({ reducer: (_, next) => next, default: () => [] }),
    /** Invalid model replies in a row this turn (step 3); 0 once the model gives a valid one. Above 0 the llm node runs again. */
    failedAttempts: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),

    // Counters for the step 5 limits.
    steps: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
    startedAt: Annotation<number>({ reducer: (_, next) => next, default: () => Date.now() }),
    cost: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
});

/** A snapshot of the run state, as each node receives it. */
export type LoopState<S> = ReturnType<typeof createLoopState<S>>["State"];

/** What a node returns: the channels it changes. */
export type LoopUpdate<S> = Partial<LoopState<S>>;
