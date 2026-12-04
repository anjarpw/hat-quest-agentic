import type { AgentConfig, RunHalt } from "../model.js";
import { type AskHuman, runGuardrail } from "./guardrail.js";

export interface EnsuredHats {
    /** The hats to wear: the requested ones if accepted, otherwise the current ones. */
    validHats: string[];
    halt: RunHalt | null;
}

/**
 * Step 2.1-2.2: checks a requested hat change, and turns any problem into a halt.
 * - no change requested (`null`): keep the current hats
 * - 2.1 the request must be a non-empty list of known hats; duplicates are dropped
 * - 2.2 hat guardrail (`config.guardrails.hat`): runs only when the hats change, so an `ask` does not repeat every loop
 *
 * On a halt, `validHats` stays the current hats. `onAskHumanNeeded` is called when the guardrail answers `ask`.
 */
export async function ensureHats<S>(
    config: Pick<AgentConfig<S>, "hats" | "guardrails">,
    currentState: Readonly<S>,
    currentHats: string[],
    requestedHats: string[] | null,
    onAskHumanNeeded: AskHuman,
): Promise<EnsuredHats> {
    if (requestedHats === null) return { validHats: currentHats, halt: null };
    const reject = (reason: string): EnsuredHats => ({ validHats: currentHats, halt: { step: "hat", reason } });

    // The request may come straight from the LLM's tool arguments, so check its shape too.
    if (!Array.isArray(requestedHats) || requestedHats.length === 0) return reject("No hats requested");
    const unknown = requestedHats.filter((h) => typeof h !== "string" || !Object.hasOwn(config.hats, h));
    if (unknown.length) return reject(`Unknown hat(s): ${unknown.join(", ")}`);
    const next = [...new Set(requestedHats)];

    const guard = config.guardrails?.hat;
    if (!guard) return { validHats: next, halt: null };
    const halt = await runGuardrail("hat", next, () => guard(next, currentState), onAskHumanNeeded);
    if (halt) return { validHats: currentHats, halt };
    return { validHats: next, halt: null };
}
