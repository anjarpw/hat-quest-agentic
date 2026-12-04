import type { AgentConfig, Memory, RunHalt, ToolCall, ToolResult } from "../model.js";
import { businessTool } from "./controlFlow.js";
import { errorText } from "./error.js";

export interface LoadedTools {
    areToolsLoadedSuccessfully: boolean;
    halt: RunHalt | null;
    /** Names of the tools the worn hats give, duplicates dropped. Empty on a halt. */
    tools: string[];
    /** Context text from the worn hats' loaders, in hat order. Empty on a halt. */
    context: string[];
}

/**
 * Step 2.3: loads the tools and contexts of the worn hats, and turns any problem into a halt.
 * - every hat must be known (a guard: `ensureHats` checks requested hats already)
 * - every tool a hat names must exist in `config.tools`
 * - every context loader must succeed; one that throws halts the load (fail closed)
 *
 * Contexts depend on the state, so call this on every pass, not only when the hats change.
 */
export async function loadTools<S>(
    config: Pick<AgentConfig<S>, "hats" | "tools">,
    newHats: string[],
    state: Readonly<S>,
): Promise<LoadedTools> {
    const fail = (step: string, reason: string): LoadedTools => ({
        areToolsLoadedSuccessfully: false,
        halt: { step, reason },
        tools: [],
        context: [],
    });

    const unknownHats = newHats.filter((h) => !Object.hasOwn(config.hats, h));
    if (unknownHats.length) return fail("hat", `Unknown hat(s): ${unknownHats.join(", ")}`);
    const hats = newHats.map((h) => config.hats[h]!);

    const tools = [...new Set(hats.flatMap((h) => h.tools))];
    const missing = tools.filter((t) => !Object.hasOwn(config.tools, t));
    if (missing.length) return fail("tool", `Unknown tool(s): ${missing.join(", ")}`);

    const loaders = [...new Set(hats.flatMap((h) => h.contexts))];
    let context: string[];
    try {
        context = await Promise.all(loaders.map((load) => load(state)));
    } catch (err) {
        return fail("tool", `Context failed to load: ${errorText(err)}`);
    }

    return { areToolsLoadedSuccessfully: true, halt: null, tools, context };
}

/** Rejects with a timeout error if `work` takes longer than `ms`; no limit when `ms` is unset or 0. */
function withTimeout<T>(work: Promise<T>, ms: number | undefined, name: string): Promise<T> {
    if (!ms) return work;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms} ms`)), ms);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Step 4.2: invokes the business tools behind `calls` in parallel, all against the same `state`.
 * Results line up with `calls` by index; a control flow call gets `undefined` (it is handled elsewhere).
 * A throw or timeout becomes a `failed` result, so this never rejects.
 */
export async function invokeCalls<S>(
    config: Pick<AgentConfig<S>, "tools">,
    state: Readonly<S>,
    calls: ToolCall[],
): Promise<(ToolResult<S> | undefined)[]> {
    return Promise.all(calls.map(async (call): Promise<ToolResult<S> | undefined> => {
        const tool = businessTool(config, call.name);
        if (!tool) return undefined;
        try {
            return await withTimeout(tool.fn(call.args, state), tool.timeoutMs, call.name);
        } catch (err) {
            return { status: "failed", reason: errorText(err) };
        }
    }));
}

/** How one call went, as reported back to the model. */
export interface CallOutcome {
    status: "succeeded" | "failed";
    content: string;
}

/** The state a turn's results merge into. */
export interface MergeBase<S> {
    data: S;
    /** Quests already complete before this turn. */
    checklist: Readonly<Record<string, boolean>>;
    /** Notes stored before this turn. */
    memory: Readonly<Memory>;
}

/** What a turn changed; `checklist` and `memory` hold only this turn's additions. */
export interface MergedState<S> {
    data: S;
    checklist: Record<string, boolean>;
    memory: Memory;
    /** Hats asked for by `changeHats`, or null. They take effect on the next turn. */
    requestedHats: string[] | null;
    /** One per call, lined up with `calls` by index. */
    outcomes: CallOutcome[];
}

const ok = (content: string): CallOutcome => ({ status: "succeeded", content });
const failed = (content: string): CallOutcome => ({ status: "failed", content });

const json = (x: unknown): string => {
    try {
        return JSON.stringify(x) ?? String(x);
    } catch {
        return String(x);
    }
};

/**
 * Step 4.4: merges the turn's results into the state one at a time, in call order, and answers every call.
 * - business tool results (`results[i]`): failed / patch / update / replace
 * - control flow calls (`results[i]` undefined): changeHats, markQuestAsComplete, remember, retrieve
 *
 * A quest is validated against the data as merged so far, so it sees earlier calls of the same turn.
 * Never rejects: a throwing `update` or quest validator becomes a failed outcome.
 */
export async function mergeStateFromCallResults<S>(
    config: Pick<AgentConfig<S>, "quests">,
    base: MergeBase<S>,
    calls: ToolCall[],
    results: (ToolResult<S> | undefined)[],
): Promise<MergedState<S>> {
    let data = base.data;
    const checklist: Record<string, boolean> = {};
    const memory: Memory = {};
    let requestedHats: string[] | null = null;
    const outcomes: CallOutcome[] = [];

    for (const [i, call] of calls.entries()) {
        const result = results[i];
        const args = call.args as any;

        if (result) {
            switch (result.status) {
                case "failed":
                    outcomes.push(failed(`Failed${result.reason ? `: ${result.reason}` : ""}`));
                    break;
                case "patch":
                    data = { ...data, ...result.value };
                    outcomes.push(ok(`Succeeded: ${json(result.value)}`));
                    break;
                case "update":
                    try {
                        const change = result.apply(data);
                        data = { ...data, ...change };
                        outcomes.push(ok(`Succeeded: ${json(change)}`));
                    } catch (err) {
                        outcomes.push(failed(`Failed to apply result: ${errorText(err)}`));
                    }
                    break;
                case "replace":
                    data = result.value;
                    outcomes.push(ok("Succeeded: state replaced"));
                    break;
                default:
                    outcomes.push(failed(`Unknown result status: ${json(result)}`));
            }
            continue;
        }

        switch (call.name) {
            case "changeHats":
                // Checked (2.1) and guarded (2.2) in step 2 before the next LLM turn.
                requestedHats = args.hats;
                outcomes.push(ok(`Hat change to ${args.hats.join(", ")} requested; it takes effect on your next turn.`));
                break;
            case "markQuestAsComplete": {
                const name: string = args.quest;
                const quest = config.quests[name]!;
                const isDone = (q: string) => checklist[q] ?? base.checklist[q] ?? false;
                const pending = quest.requires.filter((q) => !isDone(q));
                if (pending.length) {
                    outcomes.push(failed(`Quest ${name} requires ${pending.join(", ")} to be complete first.`));
                    break;
                }
                let valid: boolean;
                try {
                    valid = await quest.validate(data);
                } catch (err) {
                    outcomes.push(failed(`Quest ${name} could not be validated: ${errorText(err)}`));
                    break;
                }
                if (valid) {
                    checklist[name] = true;
                    outcomes.push(ok(`Quest ${name} is complete.`));
                } else {
                    outcomes.push(failed(`Quest ${name} is not done yet: ${quest.definitionOfDone.join("; ")}`));
                }
                break;
            }
            case "remember":
                for (const key of args.keys as string[]) (memory[key] ??= []).push(args.note);
                outcomes.push(ok(`Remembered under ${args.keys.join(", ")}.`));
                break;
            case "retrieve": {
                const notes = Object.fromEntries((args.keys as string[]).map((k) =>
                    [k, [...(base.memory[k] ?? []), ...(memory[k] ?? [])]]));
                outcomes.push(ok(json(notes)));
                break;
            }
            default:
                outcomes.push(failed(`Unknown tool: ${call.name}`));
        }
    }

    return { data, checklist, memory, requestedHats, outcomes };
}
