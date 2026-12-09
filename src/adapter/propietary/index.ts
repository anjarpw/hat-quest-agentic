// The framework-free runner: call the LLM, run the tool calls it asks for, repeat until it stops calling tools.

import * as z from "zod";
import type { AgenticMessage, Memo } from "../../models/index.js";
import { BaseRunner, type FlowChangeUpdate, type RunnerConfig, type ToolCallEvent } from "../contract.js";
import { getExposedTools, getFlowControlToolsWithZodSchema, isQuestCompleted } from "../../helper/contextGenerator.js";
import { diffControlState, runControlTool, runDomainTool } from "../../helper/runnerSupport.js";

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


export type PropietaryRunnerOptions = {
    /** Most rounds (a model reply plus its tool calls) before the run is stopped. Default 100. */
    maxRounds?: number;
};

const DEFAULT_MAX_ROUNDS = 100;

export class PropietaryRunner<S> extends BaseRunner<S, LoopMessage> {
    private readonly maxRounds: number;
    /** The hat the model wore when it made the reply being handled. */
    private replyHat = "";

    /** `config.getModelByHat` must hand back a `LoopModel` for every hat. */
    constructor(
        config: RunnerConfig<S>,
        options: PropietaryRunnerOptions = {},
    ) {
        super(config);
        this.maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
    }

    private tryNotify(data: FlowChangeUpdate<S>){
        this.config.onStream && this.config.onStream(data)
    }

    public async run(query: string): Promise<void> {
        this.tryNotify({
            state: { type: "before-after", before: undefined, after: this.controlState.state },
            currenthat: { type: "before-after", before: undefined, after: this.controlState.currenthat },
        });
        this.controlState.historicalMessages.push({ role: "user", content: query, hat: this.controlState.currenthat });
        await this.runLoop();
    }

    private async runLoop(): Promise<void> {
        for (let round = 0; round < this.maxRounds; round++) {
            const messages = await this.handleMessagesForLlm();
            const reply = await this.callModel(messages);
            if (reply.truncated && reply.toolCalls.length === 0) {
                throw new Error(
                    `The ${this.controlState.currenthat} hat's reply was cut off at the model's token limit before any tool call; raise the context size.`,
                );
            }
            if (this.mustTerminate(reply)) {
                this.giveUp(reply);
                return;
            }
            this.replyHat = this.controlState.currenthat;
            this.controlState.historicalMessages.push({
                role: "assistant",
                content: { content: reply.content, reasoning: reply.reasoning, toolCalls: reply.toolCalls },
                hat: this.replyHat,
            });
            const toolMessages = await this.invokeToolMessage(reply);
            this.controlState.historicalMessages.push(...toolMessages);
            if(this.config.onSingleLoopCompleted){
                this.controlState = this.config.onSingleLoopCompleted(this.controlState);
            }
        }
        throw new Error(`The agent was still running after ${this.maxRounds} rounds; stopped.`);
    }

    /** The model made no tool call: there is nothing left for it to do. */
    private mustTerminate(reply: LoopReply): boolean {
        return reply.toolCalls.length === 0;
    }

    /** Stopping with quests still open is giving up: say so, with the model's last words. */
    private giveUp(reply: LoopReply): void {
        const open = Object.values(this.config.quests)
            .filter((q) => !isQuestCompleted(this.controlState, this.config, q.name))
            .map((q) => q.name);
        if (open.length === 0) return;
        const hat = this.controlState.currenthat;
        const lastWords = reply.content.trim();
        const message =
            `The LLM is giving up: the ${hat} hat made no tool call with quests still open (${open.join(", ")}).` +
            (lastWords ? ` Its last words: ${lastWords}` : "");
        const memo: Memo = { tags: ["system", "gave-up"], message };
        this.controlState = { ...this.controlState, memos: [...this.controlState.memos, memo] };
        this.tryNotify({ memos: { type: "array-in-out", takenOut: [], takenIn: [memo] } });
    }

    private async callModel(messages: LoopMessage[]): Promise<LoopReply> {
        const hatName = this.controlState.currenthat;
        const hat = this.config.hats[hatName];
        if (!hat) throw new Error(`Unknown hat "${hatName}"; known hats: ${Object.keys(this.config.hats).join(", ")}.`);
        const model = this.config.getModelByHat<LoopModel>(hat.name);
        if (!model) {
            throw new Error(
                `The ${hatName} hat needs the LLmodel, but it cannot be found`,
            );
        }
        const tools: LoopToolDefinition[] = [
            ...getExposedTools(hatName, this.config).map((t) => ({
                name: t.name,
                description: t.description,
                parameters: t.paramsSchema,
            })),
            ...getFlowControlToolsWithZodSchema(this.config).map((t) => ({
                name: t.name,
                description: t.description,
                parameters: z.toJSONSchema(t.paramsSchema as z.ZodType),
            })),
        ];
        return model.complete(messages, tools);
    }

    /**
     * Runs the reply's tool calls in order, each on the result of the previous one, streaming the calls,
     * the change and the responses. Returns the tool messages to append to the history.
     */
    private async invokeToolMessage(reply: LoopReply): Promise<AgenticMessage[]> {
        const hat = this.replyHat;
        const controlTools = new Map(getFlowControlToolsWithZodSchema(this.config).map((t) => [t.name, t]));

        this.tryNotify({
            toolCalls: reply.toolCalls.map((call, i): ToolCallEvent => ({
                type: "call",
                id: call.id,
                hat,
                toolName: call.name,
                params: call.args,
                // what the model thought or wrote rides on the first call only
                reasoning: i === 0 ? [reply.reasoning, reply.content].filter(Boolean).join("\n") || undefined : undefined,
            })),
        });

        const before = this.controlState;
        let current = this.controlState;
        const messages: AgenticMessage[] = [];
        const responses: ToolCallEvent[] = [];
        for (const call of reply.toolCalls) {
            const controlTool = controlTools.get(call.name);
            const step = controlTool
                ? await runControlTool(controlTool, call.args, current)
                : await runDomainTool(call.name, call.args, current, this.config);
            current = step.next;
            responses.push({ type: "response", id: call.id, hat, toolName: call.name, response: step.message });
            messages.push({
                role: "tool",
                content: { toolCallId: call.id, name: call.name, content: step.message },
                hat,
            });
        }
        this.controlState = current;

        const change: FlowChangeUpdate<S> = { ...diffControlState(before, current), toolCalls: responses };
        this.tryNotify(change);
        return messages;
    }

    protected fromInternalMessage(i: LoopMessage): AgenticMessage {
        const hat = this.controlState.currenthat;
        switch (i.role) {
            case "system":
            case "user":
                return { role: i.role, content: i.content, hat };
            case "assistant":
                return { role: "assistant", content: { content: i.content, reasoning: i.reasoning, toolCalls: i.toolCalls }, hat };
            case "tool":
                return { role: "tool", content: { toolCallId: i.toolCallId, name: i.name, content: i.content }, hat };
        }
    }

    protected toInternalMessage(m: AgenticMessage): LoopMessage {
        switch (m.role) {
            case "system":
            case "user":
                return { role: m.role, content: String(m.content) };
            case "assistant":
                return {
                    role: "assistant",
                    content: m.content?.content ?? "",
                    reasoning: m.content?.reasoning,
                    toolCalls: m.content?.toolCalls ?? [],
                };
            case "tool":
                return { role: "tool", toolCallId: m.content.toolCallId, name: m.content.name, content: m.content.content };
            default:
                throw new Error(`Unknown message role "${m.role}".`);
        }
    }
}
