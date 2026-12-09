// LangGraph adapter: runs a Config as a graph
//
//   START -> query -> adjustHat -> llm --(routeAfterLlm)--> runTool -> adjustHat ...
//                                     \-> END

import { Annotation, END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { HumanMessage, SystemMessage, ToolMessage, AIMessage, type BaseMessage, type MessageStructure, type MessageToolSet, type MessageType } from "@langchain/core/messages";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import * as z from "zod";
import type {
    BaseControlState,
    Config,
    ControlState,
    ControlTool,
    Memo,
    PostCheckParams,
} from "../../models/index.js";
import { generateContextByDefault as generateDefaultHatBasedContext, getExposedTools, getFlowControlToolsWithZodSchema, isQuestCompleted } from "../../helper/contextGenerator.js";
import type { FlowChangeUpdate, OnStreamFn, OverridingMessagesForLlmGenerationFn, Runner, ToolCallEvent } from "../contract.js";
import { diffControlState, runControlTool, runDomainTool } from "../../helper/runnerSupport.js";

/**
 * The graph's state: the ControlState fields (configRef stays on the runner), the chat messages,
 * the user's query (kept for every context, not only the first message) and the context built by adjustHat.
 */
function graphAnnotation<S>() {
    return Annotation.Root({
        ...MessagesAnnotation.spec,
        userQuery: Annotation<string>(), // not "query": a channel cannot share a node's name
        state: Annotation<S>(),
        memos: Annotation<Memo[]>(),
        currentHat: Annotation<string>(),
        invocationHistory: Annotation<Readonly<PostCheckParams<any, S>>[]>(),
    });
}

type GraphState<S> = ReturnType<typeof graphAnnotation<S>>["State"];
type GraphUpdate<S> = ReturnType<typeof graphAnnotation<S>>["Update"];

/** Each round is adjustHat -> llm -> runTool: 3 steps, so this allows about 100 rounds. */
const RECURSION_LIMIT = 300;

export class LangGraphRunner<S> implements Runner<S, BaseMessage[]> {
    private readonly listeners: OnStreamFn<S>[] = [];
    private readonly controlTools: ControlTool<any>[] = getFlowControlToolsWithZodSchema();
    private overridingFn: OverridingMessagesForLlmGenerationFn<S, BaseMessage<MessageStructure<MessageToolSet>, MessageType>[]> | null = null

    constructor(
        private readonly config: Readonly<Config<S>>,
        private readonly llmModels: Readonly<Record<string, object>>,
    ) { }
    setOverridingMessagesForLlmGeneration(fn: OverridingMessagesForLlmGenerationFn<S, BaseMessage<MessageStructure<MessageToolSet>, MessageType>[]>): void {
        this.overridingFn = fn
    }

    private async getMessagesForLlm(state: ControlState<S>, messages: BaseMessage[]): Promise<BaseMessage[]> {
        if(this.overridingFn){
            return this.overridingFn(state, messages)
        }
        const hatBasedContext = await this.getHatBasedContext(state)
        return [new SystemMessage(hatBasedContext), ...messages];
    }

    async getHatBasedContext(state: ControlState<S>): Promise<string> {
        const context = await generateDefaultHatBasedContext(state, this.config.stateSchema ?? {});
        return [context, "## Current state", "```json\n" + JSON.stringify(state.state, null, 2) + "\n```"].join("\n\n");
    }

    registerStream(onStreamFn: OnStreamFn<S>): void {
        this.listeners.push(onStreamFn);
    }

    
    async run(query: string): Promise<void> {
        const graph = this.buildGraph();
        const initial: BaseControlState<S> & { userQuery: string; invocationHistory: [] } = {
            userQuery: query,
            state: structuredClone(this.config.initialState),
            memos: [],
            currentHat: this.config.initialHatName,
            invocationHistory: [],
        };

        // the listeners first get the starting point, then one diff per node that changed something
        let current: BaseControlState<S> = { state: initial.state, memos: [], currentHat: initial.currentHat };
        this.emit({
            state: { type: "before-after", before: undefined, after: initial.state },
            currentHat: { type: "before-after", before: undefined, after: initial.currentHat },
        });

        const stream = await graph.stream(initial, { streamMode: "updates", recursionLimit: RECURSION_LIMIT });
        for await (const chunk of stream) {
            for (const update of Object.values(chunk) as GraphUpdate<S>[]) {
                if (!update) continue;
                const { change, next } = diffControlState(current, update);
                // the hat that made the calls is the one worn before this update (a CF_changeHat reply comes with the new hat)
                const toolCalls = toolCallEvents(update.messages, current.currentHat);
                if (toolCalls.length > 0) change.toolCalls = toolCalls;
                current = next;
                if (Object.keys(change).length > 0) this.emit(change);
            }
        }
    }

    /** The flow; each node is one method below. */
    buildGraph() {
        return new StateGraph(graphAnnotation<S>())
            .addNode("query", (s) => this.query(s))
            .addNode("llm", (s) => this.llm(s))
            .addNode("runTool", (s) => this.runTool(s))
            .addEdge(START, "query")
            .addEdge("query", "llm")
            .addConditionalEdges("llm", (s) => this.routeAfterLlm(s), ["runTool", END])
            .addEdge("runTool", "llm")
            .compile();
    }

    // ---------------------------------------------------------------- nodes

    /** Takes the user's query in as the first message. */
    private async query(s: GraphState<S>): Promise<GraphUpdate<S>> {

        return { messages: [new HumanMessage(s.userQuery)] };
    }


    /** Calls the current hat's model, with the hat's domain tools and the CF_ tools bound. */
    private async llm(s: GraphState<S>): Promise<GraphUpdate<S>> {
        const hat = this.config.hats[s.currentHat];
        if (!hat) throw new Error(`Unknown hat "${s.currentHat}"`);
        const model = this.llmModels[hat.llmModelName] as BaseChatModel | undefined;
        if (!model) throw new Error(`No model "${hat.llmModelName}" given for hat "${hat.name}"`);
        if (!model.bindTools) throw new Error(`Model "${hat.llmModelName}" cannot bind tools`);

        const tools = [
            ...getExposedTools(s.currentHat, this.config).map((t) => toolDefinition(t.name, t.description, t.paramsSchema)),
            ...this.controlTools.map((t) => toolDefinition(t.name, t.description, z.toJSONSchema(t.paramsSchema as z.ZodType))),
        ];
        const messages: BaseMessage[] = await this.getMessagesForLlm(this.controlStateOf(s), s.messages)
        //console.log("MESSAGES", messages)
        const toolNames = tools.map((t) => t.function.name);
        const reply = recoverTextToolCalls(
            await invokeCorrectingUnknownTools(model.bindTools(tools), messages, toolNames),
            toolNames,
        );
        // A reply cut off by the token limit has no tool calls, which would otherwise read as "done".
        const meta = reply.response_metadata as Record<string, unknown> | undefined;
        const finish = meta?.["finish_reason"] ?? meta?.["done_reason"] ?? meta?.["stop_reason"];
        if ((finish === "length" || finish === "max_tokens") && !reply.tool_calls?.length) {
            const usage = reply.usage_metadata;
            throw new Error(
                `Model "${hat.llmModelName}" (hat "${hat.name}") hit its token limit before making a tool call` +
                (usage ? ` (${usage.input_tokens} in + ${usage.output_tokens} out = ${usage.total_tokens})` : "") +
                ". Give it a larger context window or turn its thinking off.",
            );
        }
        return { messages: [reply] };
    }

    /**
     * Run the tool calls of the last message, or terminate. A reply with 0 tool calls while a quest flag
     * is still false means the LLM gave up: that is reported to the listeners as a system memo.
     */
    private routeAfterLlm(s: GraphState<S>): "runTool" | typeof END {
        const last = s.messages.at(-1);
        if (last && AIMessage.isInstance(last) && (last.tool_calls?.length ?? 0) > 0) return "runTool";

        const cs = this.controlStateOf(s);
        const openQuests = Object.keys(this.config.quests).filter((name) => !isQuestCompleted(cs, name));
        if (openQuests.length > 0) {
            const lastWords = last && AIMessage.isInstance(last) ? reasoningOf(last) : undefined;
            const memo: Memo = {
                tags: ["system", "gave-up"],
                message:
                    `The LLM is giving up: the ${s.currentHat} hat made no tool call with quests still open (${openQuests.join(", ")}).` +
                    (lastWords ? `\nIts last words: ${lastWords}` : ""),
            };
            this.emit({ memos: { type: "array-in-out", takenOut: [], takenIn: [memo] } });
        }
        return END;
    }

    /** Runs the tool calls (domain and CF_ tools) in order, each on the result of the one before, and applies their results. */
    private async runTool(s: GraphState<S>): Promise<GraphUpdate<S>> {
        const last = s.messages.at(-1);
        const calls = last && AIMessage.isInstance(last) ? (last.tool_calls ?? []) : [];

        let cs: ControlState<S> = this.controlStateOf(s);
        const replies: ToolMessage[] = [];
        for (const call of calls) {
            const reply = (content: string) => new ToolMessage({ content, tool_call_id: call.id ?? "", name: call.name });
            const controlTool = this.controlTools.find((t) => t.name === call.name);
            if (controlTool) {
                const { next, message } = await runControlTool(controlTool, call.args, cs);
                cs = next;
                replies.push(reply(message));
            } else {
                const { next, message } = await runDomainTool(call.name, call.args, cs);
                cs = next;
                replies.push(reply(message));
            }
        }

        return {
            messages: replies,
            state: cs.state,
            memos: cs.memos,
            currentHat: cs.currentHat,
            invocationHistory: cs.invocationHistory,
        };
    }

    // ---------------------------------------------------------------- helpers

    private controlStateOf(s: GraphState<S>): ControlState<S> {
        return {
            state: s.state,
            memos: s.memos,
            currentHat: s.currentHat,
            userQuery: s.userQuery,
            invocationHistory: s.invocationHistory,
            configRef: this.config,
        };
    }

    private emit(change: FlowChangeUpdate<S>): void {
        for (const listener of this.listeners) listener(change);
    }
}

/** The OpenAI-style tool definition every LangChain chat model's bindTools accepts. */
function toolDefinition(name: string, description: string, parameters: object) {
    return { type: "function" as const, function: { name, description, parameters: parameters as Record<string, unknown> } };
}

/**
 * Small models sometimes write a tool call into the message text, e.g. `CF_changeHat({"hatName": "cashier"})`,
 * instead of emitting tool_calls, which would read as giving up. When a reply has no tool_calls, every
 * `<known tool>(<JSON object>)` (or `<known tool> <JSON object>`) in its text becomes a tool call.
 */
function recoverTextToolCalls(reply: AIMessage, toolNames: string[]): AIMessage {
    if ((reply.tool_calls?.length ?? 0) > 0) return reply;
    const text = typeof reply.content === "string"
        ? reply.content
        : reply.content.map((part) => (part.type === "text" && "text" in part ? String(part.text) : "")).join("");
    if (!text) return reply;

    const names = [...toolNames].sort((a, b) => b.length - a.length).map(escapeRegExp);
    const pattern = new RegExp(`\\b(${names.join("|")})\\s*\\(?\\s*(?=\\{)`, "g");
    const calls: { name: string; args: Record<string, unknown>; id: string; type: "tool_call" }[] = [];
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        const json = balancedObjectAt(text, match.index + match[0].length);
        if (!json) continue;
        try {
            const args: unknown = JSON.parse(json);
            if (typeof args !== "object" || args === null || Array.isArray(args)) continue;
            calls.push({ name: match[1]!, args: args as Record<string, unknown>, id: `text_call_${Date.now()}_${calls.length}`, type: "tool_call" });
            pattern.lastIndex = match.index + match[0].length + json.length;
        } catch {
            // not JSON: leave it as text
        }
    }
    if (calls.length === 0) return reply;
    return new AIMessage({
        content: reply.content,
        tool_calls: calls,
        additional_kwargs: reply.additional_kwargs,
        response_metadata: reply.response_metadata,
        ...(reply.usage_metadata ? { usage_metadata: reply.usage_metadata } : {}),
        ...(reply.id ? { id: reply.id } : {}),
    });
}

/** The `{...}` starting at `start`, braces balanced and strings skipped; undefined when it never closes. */
function balancedObjectAt(text: string, start: number): string | undefined {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (inString) {
            if (c === "\\") i++;
            else if (c === '"') inString = false;
        } else if (c === '"') inString = true;
        else if (c === "{") depth++;
        else if (c === "}" && --depth === 0) return text.slice(start, i + 1);
    }
    return undefined;
}

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** How often a model that calls a tool it was not given is told so and asked again, before the error is thrown. */
const UNKNOWN_TOOL_RETRIES = 2;

/**
 * Invokes the model; when it calls a tool it was not given, some providers (Ollama: "tool 'X' not found")
 * throw instead of returning the call. The model is then told which tools exist and asked again.
 * The correction is only sent for the retry, never kept in the graph's messages.
 */
async function invokeCorrectingUnknownTools(
    model: { invoke(messages: BaseMessage[]): Promise<AIMessage> },
    messages: BaseMessage[],
    toolNames: string[],
): Promise<AIMessage> {
    let attempt = messages;
    for (let retry = 0; ; retry++) {
        try {
            return await model.invoke(attempt);
        } catch (error) {
            const unknown = /tool '([^']+)' not found/.exec(error instanceof Error ? error.message : String(error))?.[1];
            if (unknown === undefined || retry >= UNKNOWN_TOOL_RETRIES) throw error;
            attempt = [
                ...messages,
                new HumanMessage(
                    `There is no tool "${unknown}". Call only these tools: ${toolNames.join(", ")}. ` +
                    "The state changes only through them: pick the one whose description does what you need.",
                ),
            ];
        }
    }
}

/**
 * The last AI message and the tool replies after it, if any: the hat context already carries the task,
 * state, quests and memos, so older turns only take up the window. Before the first AI message, all messages (the query).
 */
function recentExchange(messages: BaseMessage[]): BaseMessage[] {
    for (let i = messages.length - 1; i >= 0; i--) {
        if (AIMessage.isInstance(messages[i])) return messages.slice(i);
    }
    return messages;
}

// ---------------------------------------------------------------- streaming

/** The tool calls in an llm update and the tool replies in a runTool update, in message order. */
function toolCallEvents(messages: GraphUpdate<unknown>["messages"], hatName: string): ToolCallEvent[] {
    const events: ToolCallEvent[] = [];
    for (const m of Array.isArray(messages) ? messages : []) {
        if (AIMessage.isInstance(m)) {
            // The reasoning belongs to the whole reply, so it rides on its first call only.
            let reasoning = reasoningOf(m);
            for (const call of m.tool_calls ?? []) {
                const event: ToolCallEvent = { type: "call", id: call.id ?? "", hatName, toolName: call.name, params: call.args };
                if (reasoning) event.reasoning = reasoning;
                reasoning = undefined;
                events.push(event);
            }
        } else if (ToolMessage.isInstance(m)) {
            const response = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
            events.push({ type: "response", id: m.tool_call_id, hatName, toolName: m.name ?? "", response });
        }
    }
    return events;
}

/**
 * What the model thought before its tool calls: its thinking (Ollama and others put it in reasoning_content,
 * only when thinking is on), then any text it wrote alongside the calls.
 */
function reasoningOf(m: AIMessage): string | undefined {
    const thinking = m.additional_kwargs?.["reasoning_content"];
    const text =
        typeof m.content === "string"
            ? m.content
            : m.content.map((part) => (part.type === "text" && "text" in part ? String(part.text) : "")).join("");
    const parts = [typeof thinking === "string" ? thinking : "", text].map((p) => p.trim()).filter(Boolean);
    return parts.length > 0 ? parts.join("\n") : undefined;
}
