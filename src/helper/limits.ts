import type { Limits, RunHalt } from "../model.js";

/** What a run has used so far, measured against `Limits`. */
export interface RunUsage {
    steps: number;
    elapsedMs: number;
    cost: number;
}

/**
 * Checks a run's usage against its limits and turns the first one reached into a halt
 * (or null to carry on). Order: steps, time, cost. A missing limit is never reached.
 */
export function checkLimits(limits: Limits | undefined, usage: RunUsage): RunHalt | null {
    const { maxSteps, maxTimeMs, maxCost } = limits ?? {};
    const { steps, elapsedMs, cost } = usage;
    if (maxSteps !== undefined && steps >= maxSteps) {
        return { step: "limit", reason: `Step limit reached (${steps} of ${maxSteps})` };
    }
    if (maxTimeMs !== undefined && elapsedMs >= maxTimeMs) {
        return { step: "limit", reason: `Time limit reached (${elapsedMs} ms of ${maxTimeMs} ms)` };
    }
    if (maxCost !== undefined && cost >= maxCost) {
        return { step: "limit", reason: `Cost limit reached (${cost} of ${maxCost})` };
    }
    return null;
}
