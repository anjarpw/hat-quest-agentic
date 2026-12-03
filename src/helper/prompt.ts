import type { AgentConfig, Memory } from "../model.js";

/** The parts of the run state the system prompt shows. */
export interface PromptState {
    /** Hats worn now. */
    hats: string[];
    /** Context text loaded for the worn hats. */
    contexts: string[];
    /** Quests marked complete. */
    checklist: Record<string, boolean>;
    memory: Memory;
}

/** System prompt for one model turn: worn and other hats, contexts, the quest checklist, memory keys and rules. */
export function createSystemPrompt<S>(config: Pick<AgentConfig<S>, "hats" | "quests">, state: PromptState): string {
    const questNames = Object.keys(config.quests);
    const out: string[] = ["You are an agent working through quests. You wear hats: roles that decide which tools you have."];

    out.push("", "## Hats you wear");
    for (const h of state.hats) out.push(`- ${h}: ${config.hats[h]!.description}`);
    const others = Object.keys(config.hats).filter((h) => !state.hats.includes(h));
    if (others.length) {
        out.push("", "## Other hats (switch with changeHats, called on its own)");
        for (const h of others) out.push(`- ${h}: ${config.hats[h]!.description}`);
    }

    if (state.contexts.length) out.push("", "## Context", ...state.contexts);

    if (questNames.length) {
        out.push("", "## Quests");
        for (const [name, q] of Object.entries(config.quests)) {
            out.push(`- [${state.checklist[name] ? "x" : " "}] ${name}`);
            if (q.requires.length) out.push(`  requires: ${q.requires.join(", ")}`);
            if (q.hats.length) out.push(`  suggested hats: ${q.hats.join(", ")}`);
            for (const d of q.definitionOfDone) out.push(`  done when: ${d}`);
        }
    }

    const keys = Object.keys(state.memory);
    if (keys.length) out.push("", `## Memory keys (read with retrieve)`, keys.join(", "));

    out.push(
        "",
        "## Rules",
        "- Use the tools to make progress. Calls in one turn may run in parallel.",
        ...(questNames.length ? ["- When a quest is done, propose it with markQuestAsComplete."] : []),
        "- When you are finished, reply to the user in plain text with no tool calls.",
    );
    return out.join("\n");
}
