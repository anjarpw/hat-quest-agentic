import type { AgentConfig, RunHalt } from "../model.js";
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
