import { END, START, StateGraph } from "@langchain/langgraph";
import type { AgentConfig } from "../../model.js";
import type { RunHandle, Runner } from "../contract.js";
import { createControlFlowSpecs } from "../../helper/controlFlow.js";
import { acceptQuery, adjustHat, llm, prepareResponse, repeat, toolInvocation } from "./nodes.js";
import { routeAfterAcceptQuery, routeAfterAdjustHat, routeAfterRepeat } from "./routes.js";
import { createLoopState, type LoopState } from "./state.js";
import { diffLoopState } from "./stream.js";
import type { LangraphProcessOptions, NodeContext } from "./types.js";

export type { LangraphProcessOptions, ToolCallingModel } from "./types.js";

/** The compiled LangGraph process for a config; `graph` is what you invoke. */
export class LangraphProcess<S> implements Runner<S> {
    /** Run state flowing through the graph: its channels, reducers and defaults. */
    readonly loopState;
    /** The compiled graph: `invoke` it, `stream` it, or resume it with `new Command({ resume })`. */
    readonly graph;

    constructor(config: AgentConfig<S>, options: LangraphProcessOptions = {}) {
        this.loopState = createLoopState(config);
        const ctx: NodeContext<S> = { config, options, controlFlowSpecs: createControlFlowSpecs(config) };

        this.graph = new StateGraph(this.loopState)
            .addNode("acceptQuery", (s) => acceptQuery(ctx, s))
            .addNode("adjustHat", (s) => adjustHat(ctx, s))
            .addNode("llm", (s) => llm(ctx, s))
            .addNode("toolInvocation", (s) => toolInvocation(ctx, s))
            .addNode("repeat", (s) => repeat(ctx, s))
            .addNode("prepareResponse", (s) => prepareResponse(ctx, s))
            .addEdge(START, "acceptQuery")
            .addConditionalEdges("acceptQuery", routeAfterAcceptQuery<S>, ["adjustHat", "prepareResponse"])
            .addConditionalEdges("adjustHat", routeAfterAdjustHat<S>, ["llm", "prepareResponse"])
            .addEdge("llm", "toolInvocation")
            .addEdge("toolInvocation", "repeat")
            .addConditionalEdges("repeat", routeAfterRepeat<S>, ["adjustHat", "prepareResponse"])
            .addEdge("prepareResponse", END)
            .compile({ checkpointer: options.checkpointer });
    }

    /**
     * Runs the graph for a query and reports each change of run state through `onStream`.
     * `threadId` is needed with a checkpointer (e.g. to resume after an `ask` interrupt).
     */
    run(query: string, threadId?: string): RunHandle<S> {
        const handle: RunHandle<S> = { onStream: () => {}, promise: Promise.resolve() };
        handle.promise = (async () => {
            // Let the caller set `onStream` before the first change is reported.
            await Promise.resolve();
            const stream = await this.graph.stream(
                { query },
                { streamMode: "values", ...(threadId && { configurable: { thread_id: threadId } }) },
            );
            let prev: Partial<LoopState<S>> = {};
            for await (const snapshot of stream) {
                const next = snapshot as LoopState<S>;
                const changes = diffLoopState(prev, next);
                if (changes) handle.onStream(changes);
                prev = next;
            }
        })();
        return handle;
    }
}

/** Builds the compiled LangGraph process for the given config. */
export const generateLangraphProcess = <S>(config: AgentConfig<S>, options: LangraphProcessOptions = {}) =>
    new LangraphProcess(config, options).graph;
