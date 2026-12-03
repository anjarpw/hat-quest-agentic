import type { AgentConfig, ModelToolSpec } from "../model.js";

const isStringList = (x: unknown): x is string[] =>
    Array.isArray(x) && x.length > 0 && x.every((k) => typeof k === "string");

/**
 * Control flow tools offered to the model on every turn, as JSON Schema.
 * - changeHats: hat names limited to `config.hats`
 * - markQuestAsComplete: only when there are quests; names limited to `config.quests`
 * - remember / retrieve: session memory
 */
export function createControlFlowSpecs<S>(config: Pick<AgentConfig<S>, "hats" | "quests">): ModelToolSpec[] {
    const hatNames = Object.keys(config.hats);
    const questNames = Object.keys(config.quests);
    return [
        {
            name: "changeHats",
            description: "Replace the hats you wear with these. Must be the only call in its turn.",
            schema: {
                type: "object",
                properties: { hats: { type: "array", items: { type: "string", enum: hatNames }, minItems: 1, description: "Hats to wear from now on" } },
                required: ["hats"],
            },
        },
        ...(questNames.length
            ? [{
                name: "markQuestAsComplete",
                description: "Propose that a quest is done. It is checked against the quest's definition of done.",
                schema: {
                    type: "object",
                    properties: { quest: { type: "string", enum: questNames, description: "Quest to mark complete" } },
                    required: ["quest"],
                },
            }]
            : []),
        {
            name: "remember",
            description: "Store a note for later in this session, filed under one or more keywords.",
            schema: {
                type: "object",
                properties: {
                    keys: { type: "array", items: { type: "string" }, minItems: 1, description: "Keywords to file the note under" },
                    note: { type: "string", description: "The note" },
                },
                required: ["keys", "note"],
            },
        },
        {
            name: "retrieve",
            description: "Read the notes stored under these keywords.",
            schema: {
                type: "object",
                properties: { keys: { type: "array", items: { type: "string" }, minItems: 1, description: "Keywords to look up" } },
                required: ["keys"],
            },
        },
    ];
}

/**
 * Checks one control flow call's arguments; returns an error or null.
 * Hat and quest names must be own keys of `config.hats` / `config.quests`.
 */
export function checkControlFlow<S>(config: Pick<AgentConfig<S>, "hats" | "quests">, name: string, args: unknown): string | null {
    const a = (args ?? {}) as Record<string, unknown>;
    switch (name) {
        case "changeHats": {
            if (!isStringList(a.hats)) return "hats must be a non-empty list of hat names";
            const unknown = a.hats.filter((h) => !Object.hasOwn(config.hats, h));
            return unknown.length ? `Unknown hat(s): ${unknown.join(", ")}` : null;
        }
        case "markQuestAsComplete":
            return typeof a.quest === "string" && Object.hasOwn(config.quests, a.quest) ? null : `Unknown quest: ${a.quest}`;
        case "remember":
            if (!isStringList(a.keys)) return "keys must be a non-empty list of strings";
            return typeof a.note === "string" && a.note ? null : "note must be a non-empty string";
        case "retrieve":
            return isStringList(a.keys) ? null : "keys must be a non-empty list of strings";
        default:
            return `Unknown tool: ${name}`;
    }
}
