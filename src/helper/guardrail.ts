import type { GuardrailVerdict, HumanDecision, RunHalt } from "../model.js";
import { errorText } from "./error.js";

/** What is shown to the human when a guardrail answers `ask`. Answer with a `HumanDecision`. */
export interface GuardrailInterrupt {
    step: string;
    reason: string;
    /** What the guardrail was judging (the query, a tool call, a response...). */
    subject: unknown;
}

/** Asks a human to decide; e.g. LangGraph's `interrupt`, which pauses the run until resumed. */
export type AskHuman = (payload: GuardrailInterrupt) => HumanDecision | undefined | Promise<HumanDecision | undefined>;

/**
 * Runs one guardrail and turns its verdict into a halt (or null to carry on).
 * - missing guardrail: allow
 * - throws: reject (fail closed)
 * - ask: hands the question to `ask`; carries on only if the human approves
 * - unknown verdict: reject
 *
 * `ask` may throw to pause the run (LangGraph's `interrupt` does); that error is not caught.
 */
export async function runGuardrail<T>(
    step: string,
    subject: T,
    check: (() => Promise<GuardrailVerdict>) | undefined,
    ask: AskHuman,
): Promise<RunHalt | null> {
    if (!check) return null;

    let verdict: GuardrailVerdict;
    try {
        verdict = await check();
    } catch (err) {
        return { step, reason: `Guardrail failed: ${errorText(err)}` };
    }

    switch (verdict.verdict) {
        case "allow":
            return null;
        case "reject":
            return { step, reason: verdict.reason };
        case "ask": {
            const decision = await ask({ step, reason: verdict.reason, subject });
            if (decision?.approved === true) return null;
            return { step, reason: decision?.reason ?? `Not approved: ${verdict.reason}` };
        }
        default:
            return { step, reason: `Unknown guardrail verdict: ${JSON.stringify(verdict)}` };
    }
}
