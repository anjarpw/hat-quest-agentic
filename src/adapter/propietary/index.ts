// Framework-free adapter: runs a Config as a plain agentic loop, with no LangChain or LangGraph.
//
//   query -> [ adjust hat context -> llm -> run its tool calls ] -> ... until the llm makes no tool call
//
// Whatever serves a hat's model only has to implement LoopModel.

import * as z from "zod";
import type { BaseControlState, ControlState, ControlTool, Config, Memo } from "../../models/index.js";
import {
    generateContextByDefault as generateDefaultHatBasedContext,
    getExposedTools,
    getFlowControlToolsWithZodSchema,
    isQuestCompleted,
} from "../../helper/contextGenerator.js";
import { diffControlState, runControlTool, runDomainTool } from "../../helper/runnerSupport.js";
import type { FlowChangeUpdate, OnStreamFn, OverridingMessagesForLlmGenerationFn, Runner, ToolCallEvent } from "../contract.js";

// ---------------------------------------------------------------- what a model has to speak

export type LoopToolCall = { id: string; name: string; args: Record<string, unknown> };

export type LoopMessage =
    | { role: "system" | "user"; content: string }
    | { role: "assistant"; content: string; reasoning?: string; toolCalls: LoopToolCall[] }
    | { role: "tool"; toolCallId: string; name: string; content: string };

/** A tool as the model sees it; `parameters` is a JSON Schema. */
export type LoopToolDefinition = { name: string; description: string; parameters: object };

export type LoopReply = {
    content: string;
    /** What the model thought, when the provider reports it. */
    reasoning?: string;
    toolCalls: LoopToolCall[];
    /** The provider cut the reply off at its token limit. */
    truncated?: boolean;
};

export interface LoopModel {
    complete(messages: LoopMessage[], tools: LoopToolDefinition[]): Promise<LoopReply>;
}

// ---------------------------------------------------------------- the runner

export type AgenticLoopOptions = {
    /** Rounds of llm + tool calls before the run is given up as stuck. Default 100. */
    maxRounds?: number;
};

const DEFAULT_MAX_ROUNDS = 100;

export class AgenticLoopRunner<S> implements Runner<S, LoopMessage[]> {
    private readonly listeners: OnStreamFn<S>[] = [];
    private readonly controlTools: ControlTool<any>[] = getFlowControlToolsWithZodSchema();
    private readonly maxRounds: number;
    private overridingFn: OverridingMessagesForLlmGenerationFn<S, LoopMessage[]> | null = null;

    constructor(
        private readonly config: Readonly<Config<S>>,
        private readonly llmModels: Readonly<Record<string, LoopModel>>,
        options: AgenticLoopOptions = {},
    ) {
        this.maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
    }

    registerStream(onStreamFn: OnStreamFn<S>): void {
        this.listeners.push(onStreamFn);
    }

    setOverridingMessagesForLlmGeneration(fn: OverridingMessagesForLlmGenerationFn<S, LoopMessage[]>): void {
        this.overridingFn = fn;
    }

    async getHatBasedContext(state: ControlState<S>): Promise<string> {
        const context = await generateDefaultHatBasedContext(state, this.config.stateSchema ?? {});
        return [context, "## Current state", "```json\n" + JSON.stringify(state.state, null, 2) + "\n```"].join("\n\n");
    }

    async run(query: string): Promise<void> {
        let cs: ControlState<S> = {
            state: structuredClone(this.config.initialState),
            memos: [],
            currentHat: this.config.initialHatName,
            userQuery: query,
            invocationHistory: [],
            configRef: this.config,
        };
        // the listeners first get the starting point, then one diff per step that changed something
        this.emit({
            state: { type: "before-after", before: undefined, after: cs.state },
            currentHat: { type: "before-after", before: undefined, after: cs.currentHat },
        });

        let messages: LoopMessage[] = [];

        for (let round = 0; round < this.maxRounds; round++) {
            // ---- a new hat starts from the user query only: what the previous hat said and did is left behind
            // (its findings travel in the state and the memos, which the hat's system context carries)
            if(this.overridingFn){
                messages = await this.overridingFn(cs, messages)
            }

            // ---- llm: the current hat's model, with the hat's domain tools and the CF_ tools
            const reply = await this.callLlm(cs, messages);
            messages.push({
                role: "assistant",
                content: reply.content,
                ...(reply.reasoning ? { reasoning: reply.reasoning } : {}),
                toolCalls: reply.toolCalls,
            });

            // ---- no tool call: the run ends
            if (reply.toolCalls.length === 0) {
                this.reportGivingUp(cs, reply);
                return;
            }
            this.emit({ toolCalls: callEvents(reply, cs.currentHat) });

            // ---- tools: in order, each on the result of the one before
            const before: BaseControlState<S> = cs;
            const responses: ToolCallEvent[] = [];
            for (const call of reply.toolCalls) {
                const { next, message } = await this.runCall(call, cs);
                cs = next;
                messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: message });
                // the hat that made the call is the one worn before this round's tools (a CF_changeHat reply comes with the new hat)
                responses.push({ type: "response", id: call.id, hatName: before.currentHat, toolName: call.name, response: message });
            }

            const { change } = diffControlState(before, cs);
            change.toolCalls = responses;
            this.emit(change);
        }

        throw new Error(`The agent was still running after ${this.maxRounds} rounds; stopped.`);
    }

    // ---------------------------------------------------------------- steps

    /** The message a run starts from: the user's query. */


    private async callLlm(cs: ControlState<S>, messages: LoopMessage[]): Promise<LoopReply> {
        const hat = this.config.hats[cs.currentHat];
        if (!hat) throw new Error(`Unknown hat "${cs.currentHat}"`);
        const model = this.llmModels[hat.llmModelName];
        if (!model) throw new Error(`No model "${hat.llmModelName}" given for hat "${hat.name}"`);

        const tools: LoopToolDefinition[] = [
            ...getExposedTools(cs.currentHat, this.config).map((t) => ({
                name: t.name,
                description: t.description,
                parameters: t.paramsSchema,
            })),
            ...this.controlTools.map((t) => ({
                name: t.name,
                description: t.description,
                parameters: z.toJSONSchema(t.paramsSchema as z.ZodType),
            })),
        ];

        const reply = await model.complete(await this.messagesForLlm(cs, messages), tools);
        // A reply cut off by the token limit has no tool calls, which would otherwise read as "done".
        if (reply.truncated && reply.toolCalls.length === 0) {
            throw new Error(
                `Model "${hat.llmModelName}" (hat "${hat.name}") hit its token limit before making a tool call. ` +
                "Give it a larger context window or turn its thinking off.",
            );
        }
        return reply;
    }

    private async messagesForLlm(cs: ControlState<S>, messages: LoopMessage[]): Promise<LoopMessage[]> {
        if (this.overridingFn) return this.overridingFn(cs, messages);
        return [{ role: "system", content: await this.getHatBasedContext(cs) }, ...messages];
    }

    private runCall(call: LoopToolCall, cs: ControlState<S>) {
        const controlTool = this.controlTools.find((t) => t.name === call.name);
        return controlTool ? runControlTool(controlTool, call.args, cs) : runDomainTool(call.name, call.args, cs);
    }

    /** A reply with 0 tool calls while a quest is still open means the LLM gave up: reported as a system memo. */
    private reportGivingUp(cs: ControlState<S>, reply: LoopReply): void {
        const openQuests = Object.keys(this.config.quests).filter((name) => !isQuestCompleted(cs, name));
        if (openQuests.length === 0) return;
        const lastWords = [reply.reasoning, reply.content].map((p) => p?.trim()).filter(Boolean).join("\n");
        const memo: Memo = {
            tags: ["system", "gave-up"],
            message:
                `The LLM is giving up: the ${cs.currentHat} hat made no tool call with quests still open (${openQuests.join(", ")}).` +
                (lastWords ? `\nIts last words: ${lastWords}` : ""),
        };
        this.emit({ memos: { type: "array-in-out", takenOut: [], takenIn: [memo] } });
    }

    private emit(change: FlowChangeUpdate<S>): void {
        for (const listener of this.listeners) listener(change);
    }
}

/** The calls of a reply; its reasoning belongs to the whole reply, so it rides on the first call only. */
function callEvents(reply: LoopReply, hatName: string): ToolCallEvent[] {
    const reasoning = [reply.reasoning, reply.content].map((p) => p?.trim()).filter(Boolean).join("\n");
    return reply.toolCalls.map((call, i): ToolCallEvent => ({
        type: "call",
        id: call.id,
        hatName,
        toolName: call.name,
        params: call.args,
        ...(i === 0 && reasoning ? { reasoning } : {}),
    }));
}
