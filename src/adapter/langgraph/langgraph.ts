import { END, START, StateGraph } from "@langchain/langgraph";
import type { AgentConfig, Limits } from "../../model.js";
import type { OnStreamFn, Runner } from "../contract.js";
import { diffLoopState, isEmptyChange, type LoopSnapshot } from "./flowChange.js";
import { createControlFlowSpecs } from "../../helper/controlFlow.js";
import {
    acceptQuery, adjustHat, invokeTools, llm, loadHatTools, mergeResults, postToolGuardrail, prepareLlm, prepareResponse,
    preToolGuardrail, repeat,
} from "./nodes.js";
import {
    routeAfterAcceptQuery, routeAfterAdjustHat, routeAfterLlm, routeAfterLoadHatTools, routeAfterPostToolGuardrail,
    routeAfterPrepareLlm, routeAfterPreToolGuardrail, routeAfterRepeat,
} from "./routes.js";
import { createLoopState } from "./state.js";
import type { LangraphProcessOptions, NodeContext } from "./types.js";

export type { LangraphProcessOptions, ToolCallingModel } from "./types.js";

/** Superstep cap when no `maxSteps` is set: a safety net only; the time and cost limits should stop the run first. */
const DEFAULT_RECURSION_LIMIT = 1000;

/**
 * LangGraph's superstep cap (its default, 25, would cut a run off after about 4 turns).
 * Sized so `maxSteps` is always the limit that stops the run: acceptQuery and prepareResponse once,
 * then per turn adjustHat, loadHatTools, prepareLlm, preToolGuardrail, invokeTools, postToolGuardrail, mergeResults,
 * repeat and up to 1 + maxSchemaRetries llm attempts.
 */
const NODES_PER_TURN = 8;
const recursionLimitFor = (limits: Limits | undefined): number => {
    const { maxSteps, maxSchemaRetries = 2 } = limits ?? {};
    return maxSteps === undefined ? DEFAULT_RECURSION_LIMIT : 2 + maxSteps * (NODES_PER_TURN + 1 + maxSchemaRetries);
};

/** The compiled LangGraph process for a config; `graph` is what you invoke. */
export class LangraphProcess<S> implements Runner<S> {
    /** Run state flowing through the graph: its channels, reducers and defaults. */
    readonly loopState;
    /** The compiled graph: `invoke` it, `stream` it, or resume it with `new Command({ resume })`. */
    readonly graph;
    private readonly streams: OnStreamFn<S>[] = [];
    private readonly usesCheckpointer: boolean;
    private runCount = 0;

    constructor(config: AgentConfig<S>, options: LangraphProcessOptions = {}) {
        this.usesCheckpointer = !!options.checkpointer;
        this.loopState = createLoopState(config);
        const ctx: NodeContext<S> = { config, options, controlFlowSpecs: createControlFlowSpecs(config) };

        this.graph = new StateGraph(this.loopState)
            .addNode("acceptQuery", (s) => acceptQuery(ctx, s))
            .addNode("adjustHat", (s) => adjustHat(ctx, s))
            .addNode("loadHatTools", (s) => loadHatTools(ctx, s))
            .addNode("prepareLlm", (s) => prepareLlm(ctx, s))
            .addNode("llm", (s) => llm(ctx, s))
            .addNode("preToolGuardrail", (s) => preToolGuardrail(ctx, s))
            .addNode("invokeTools", (s) => invokeTools(ctx, s))
            .addNode("postToolGuardrail", (s) => postToolGuardrail(ctx, s))
            .addNode("mergeResults", (s) => mergeResults(ctx, s))
            .addNode("repeat", (s) => repeat(ctx, s))
            .addNode("prepareResponse", (s) => prepareResponse(ctx, s))
            .addEdge(START, "acceptQuery")
            .addConditionalEdges("acceptQuery", routeAfterAcceptQuery<S>, ["adjustHat", "prepareResponse"])
            .addConditionalEdges("adjustHat", routeAfterAdjustHat<S>, ["loadHatTools", "prepareResponse"])
            .addConditionalEdges("loadHatTools", routeAfterLoadHatTools<S>, ["prepareLlm", "prepareResponse"])
            .addConditionalEdges("prepareLlm", routeAfterPrepareLlm<S>, ["llm", "prepareResponse"])
            .addConditionalEdges("llm", routeAfterLlm<S>, ["llm", "preToolGuardrail", "prepareResponse"])
            .addConditionalEdges("preToolGuardrail", routeAfterPreToolGuardrail<S>, ["invokeTools", "prepareResponse"])
            .addEdge("invokeTools", "postToolGuardrail")
            .addConditionalEdges("postToolGuardrail", routeAfterPostToolGuardrail<S>, ["mergeResults", "prepareResponse"])
            .addEdge("mergeResults", "repeat")
            .addConditionalEdges("repeat", routeAfterRepeat<S>, ["adjustHat", "prepareResponse"])
            .addEdge("prepareResponse", END)
            .compile({ checkpointer: options.checkpointer })
            // Baked into the graph so `run`, `invoke` and `stream` all get it.
            .withConfig({ recursionLimit: recursionLimitFor(config.limits) });
    }

    /** Adds a listener; every run reports each change of its state to every listener, in order. */
    registerStream(onStreamFn: OnStreamFn<S>): void {
        this.streams.push(onStreamFn);
    }

    /**
     * Runs the graph for the query. After each step the new state is compared with the previous one
     * and the difference goes to the listeners. Resolves when the run ends, halts, or pauses on `ask`.
     */
    async run(query: string): Promise<void> {
        // A checkpointer needs a thread; each run gets its own.
        const thread = this.usesCheckpointer ? { configurable: { thread_id: `run-${Date.now()}-${++this.runCount}` } } : {};
        const states = await this.graph.stream({ query }, { ...thread, streamMode: "values" });

        let prev: LoopSnapshot<S> | undefined;
        for await (const state of states) {
            const update = diffLoopState(prev, state as LoopSnapshot<S>);
            prev = state as LoopSnapshot<S>;
            if (isEmptyChange(update)) continue;
            for (const onStream of this.streams) onStream(update);
        }
    }
}

/** Builds the compiled LangGraph process for the given config. */
export const generateLangraphProcess = <S>(config: AgentConfig<S>, options: LangraphProcessOptions = {}) =>
    new LangraphProcess(config, options).graph;
