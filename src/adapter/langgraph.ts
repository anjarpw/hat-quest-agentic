import type { BaseMessage } from "@langchain/core/messages";
import { Annotation, END, messagesStateReducer, START, StateGraph } from "@langchain/langgraph";
import type { AgentConfig, InvokedCall, Memory } from "../model.js";


/** Builds the compiled LangGraph process for the given config. Nodes are still empty stubs. */
export function generateLangraphProcess<S>(config: AgentConfig<S>) {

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

        // Within-run channels, not part of RunState.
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
    const acceptQuery = async (_state: LoopStateType): Promise<Partial<LoopStateType>> => ({});

    /** Step 2: Adjust hat. 2.1 check requested change, 2.2 hat guardrail, 2.3 load tools and contexts. */
    const adjustHat = async (state: LoopStateType): Promise<Partial<LoopStateType>> => {

        return {}
    };

    /** Step 3: LLM. 3.1 decide quest / change hat / propose complete, 3.2 pick tools and arguments. */
    const llm = async (_state: LoopStateType): Promise<Partial<LoopStateType>> => ({});

    /** Step 4: Tool invocation. 4.1 pre guardrail, 4.2 invoke, 4.3 post guardrail, 4.4 append result. */
    const toolInvocation = async (_state: LoopStateType): Promise<Partial<LoopStateType>> => ({});

    /** Step 5: Repeat. Decides whether to loop back to step 2 (see `routeAfterRepeat`). */
    const repeat = async (_state: LoopStateType): Promise<Partial<LoopStateType>> => ({});

    /** Step 6: Prepare response. 6.1 output guardrail, 6.2 return. */
    const prepareResponse = async (_state: LoopStateType): Promise<Partial<LoopStateType>> => ({});

    /** Loop until every quest is complete or a limit (steps, time, cost) is hit. */
    const routeAfterRepeat = (_state: LoopStateType): "adjustHat" | "prepareResponse" => "prepareResponse";

    return new StateGraph(LoopState)
        .addNode("acceptQuery", acceptQuery)
        .addNode("adjustHat", adjustHat)
        .addNode("llm", llm)
        .addNode("toolInvocation", toolInvocation)
        .addNode("repeat", repeat)
        .addNode("prepareResponse", prepareResponse)
        .addEdge(START, "acceptQuery")
        .addEdge("acceptQuery", "adjustHat")
        .addEdge("adjustHat", "llm")
        .addEdge("llm", "toolInvocation")
        .addEdge("toolInvocation", "repeat")
        .addConditionalEdges("repeat", routeAfterRepeat, ["adjustHat", "prepareResponse"])
        .addEdge("prepareResponse", END)
        .compile();
}