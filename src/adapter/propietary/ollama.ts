// A LoopModel served by a local Ollama, over its REST API (no client library).
//
//   new OllamaLoopModel({ model: "granite4.1:3b", numCtx: 16384 })
//
// The server is OLLAMA_HOST, or http://127.0.0.1:11434.

import type { LoopMessage, LoopModel, LoopReply, LoopToolDefinition } from "./index.js";

export type OllamaLoopModelOptions = {
    model: string;
    temperature?: number;
    /** Context window in tokens, shared by prompt and reply. */
    numCtx?: number;
    /** Lets thinking models think before answering. */
    think?: boolean;
    /** Defaults to OLLAMA_HOST, then http://127.0.0.1:11434. */
    host?: string;
};

type OllamaMessage = {
    role: string;
    content: string;
    tool_name?: string;
    tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[];
};

type OllamaChatResponse = {
    message?: OllamaMessage & { thinking?: string };
    done_reason?: string;
    error?: string;
};

export class OllamaLoopModel implements LoopModel {
    private readonly host: string;
    private callCount = 0;

    constructor(private readonly options: OllamaLoopModelOptions) {
        const host = options.host ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
        // OLLAMA_HOST may come as "host:port" without a scheme
        this.host = (/^https?:\/\//.test(host) ? host : `http://${host}`).replace(/\/+$/, "");
    }

    async complete(messages: LoopMessage[], tools: LoopToolDefinition[]): Promise<LoopReply> {
        const bodyReq = JSON.stringify({
                model: this.options.model,
                messages: messages.map(toOllamaMessage),
                tools: tools.map((t) => ({
                    type: "function",
                    function: { name: t.name, description: t.description, parameters: t.parameters },
                })),
                stream: false,
                think: this.options.think ?? false,
                options: { temperature: this.options.temperature ?? 0, num_ctx: this.options.numCtx },
            })
        const response = await fetch(`${this.host}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: bodyReq,
        });
        const bodyRes = (await response.json().catch(() => ({}))) as OllamaChatResponse;
        if (!response.ok || bodyRes.error || !bodyRes.message) {
            throw new Error(`Ollama (${this.host}) failed on "${this.options.model}": ${bodyRes.error ?? response.statusText}`);
        }

        return {
            content: bodyRes.message.content ?? "",
            ...(bodyRes.message.thinking ? { reasoning: bodyRes.message.thinking } : {}),
            // Ollama gives no call ids; the loop needs one to pair each call with its reply.
            toolCalls: (bodyRes.message.tool_calls ?? []).map((c) => ({
                id: `call_${++this.callCount}`,
                name: c.function.name,
                args: c.function.arguments ?? {},
            })),
            truncated: bodyRes.done_reason === "length",
        };
    }
}

function toOllamaMessage(m: LoopMessage): OllamaMessage {
    switch (m.role) {
        case "assistant":
            return {
                role: "assistant",
                content: m.content,
                ...(m.toolCalls.length > 0
                    ? { tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.args } })) }
                    : {}),
            };
        case "tool":
            return { role: "tool", tool_name: m.name, content: m.content };
        default:
            return { role: m.role, content: m.content };
    }
}
