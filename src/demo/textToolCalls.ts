// Some small local models (qwen2.5-coder:3b on Ollama among them) answer a tool call as JSON text,
// e.g. {"name":"scanItem","arguments":{"sku":"MN-WATER"}}, instead of a native tool call, so Ollama
// returns it as `content` and the loop sees no call. This wrapper turns such text back into tool calls.

import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import type { ToolCallingModel } from "../adapter/langgraph/types.js";
import type { ModelToolSpec } from "../model.js";

type Call = { name: string; args: Record<string, unknown> };

/** Every top-level JSON object or array in `text`, in order (code fences and prose around them are skipped). */
export function jsonValues(text: string): unknown[] {
    const found: unknown[] = [];
    for (let start = 0; start < text.length; start++) {
        const open = text[start];
        if (open !== "{" && open !== "[") continue;
        let depth = 0;
        let inString = false;
        for (let i = start; i < text.length; i++) {
            const ch = text[i];
            if (inString) {
                if (ch === "\\") i++;
                else if (ch === '"') inString = false;
            } else if (ch === '"') inString = true;
            else if (ch === "{" || ch === "[") depth++;
            else if ((ch === "}" || ch === "]") && --depth === 0) {
                try {
                    found.push(JSON.parse(text.slice(start, i + 1)));
                    start = i;
                } catch { /* not JSON: try the next opening bracket */ }
                break;
            }
        }
    }
    return found;
}

/** `{"type":"string","value":"X"}` → `"X"`: the model sometimes echoes the schema around a value. */
const unwrap = (v: unknown): unknown =>
    v && typeof v === "object" && !Array.isArray(v) && "value" in v && Object.keys(v).every((k) => k === "value" || k === "type")
        ? unwrap((v as { value: unknown }).value)
        : v;

const asArgs = (raw: unknown): Record<string, unknown> => {
    const parsed = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, unwrap(v)]));
};

/** The tool calls a parsed JSON value describes, keeping only names the model was offered. */
function callsIn(value: unknown, known: Set<string>): Call[] {
    if (Array.isArray(value)) return value.flatMap((v) => callsIn(v, known));
    if (!value || typeof value !== "object") return [];
    const o = value as Record<string, unknown>;
    if (Array.isArray(o.tool_calls)) return callsIn(o.tool_calls, known);
    if (o.function && typeof o.function === "object") return callsIn(o.function, known);
    if (typeof o.name !== "string" || !known.has(o.name)) return [];
    return [{ name: o.name, args: asArgs(o.arguments ?? o.args ?? o.parameters ?? {}) }];
}

/** Wraps a chat model so a reply that writes its tool calls as JSON text gets them as real tool calls. */
export function withTextToolCalls(model: ToolCallingModel, onRecovered?: (calls: Call[]) => void): ToolCallingModel {
    let next = 0;
    return {
        bindTools(tools: ModelToolSpec[]) {
            const bound = model.bindTools(tools);
            const known = new Set(tools.map((t) => t.name));
            return {
                async invoke(messages: BaseMessage[]) {
                    const reply = (await bound.invoke(messages)) as AIMessage;
                    if (reply.tool_calls?.length) return reply;
                    const text = typeof reply.content === "string" ? reply.content : reply.text;
                    const calls = jsonValues(text).flatMap((v) => callsIn(v, known));
                    if (!calls.length) return reply;
                    onRecovered?.(calls);
                    return new AIMessage({
                        content: "",
                        tool_calls: calls.map((c) => ({ id: `text_call_${next++}`, name: c.name, args: c.args, type: "tool_call" as const })),
                        usage_metadata: reply.usage_metadata,
                        response_metadata: reply.response_metadata,
                    });
                },
            };
        },
    };
}
