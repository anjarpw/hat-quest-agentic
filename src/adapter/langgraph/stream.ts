import type { ArrayOps, FlowChangeUpdate, StateChanges } from "../contract.js";
import type { LoopState } from "./state.js";

/** Elements taken out of / put into an array between two snapshots (compared by identity). */
const arrayInOut = <U>(before: readonly U[], after: readonly U[]): ArrayOps<U> | undefined => {
    const takenOut = before.filter((x) => !after.includes(x));
    const takenIn = after.filter((x) => !before.includes(x));
    return takenOut.length || takenIn.length ? { type: "array-in-out", takenOut, takenIn } : undefined;
};

/** Keys whose value changed, with their new value. */
const patch = <T extends Record<string, unknown>>(before: T, after: T): StateChanges<T> | undefined => {
    const changed = Object.fromEntries(Object.entries(after).filter(([k, v]) => before[k] !== v)) as Partial<T>;
    return Object.keys(changed).length ? { type: "patch", patch: changed } : undefined;
};

/** The whole value replaced, when it is a different reference. */
const beforeAfter = <T>(before: T | null | undefined, after: T | null | undefined): StateChanges<T> | undefined =>
    before === after ? undefined : { type: "before-after", before: before ?? undefined, after: after ?? undefined };

/**
 * What changed between two snapshots of the run state, as the contract reports it.
 * Returns null when nothing reported changed.
 */
export function diffLoopState<S>(prev: Partial<LoopState<S>>, next: LoopState<S>): FlowChangeUpdate<S> | null {
    const changes: FlowChangeUpdate<S> = {
        data: beforeAfter(prev.data, next.data),
        checklist: patch(prev.checklist ?? {}, next.checklist),
        memory: patch(prev.memory ?? {}, next.memory),
        halt: beforeAfter(prev.halt, next.halt),
        activeTools: arrayInOut(prev.activeTools ?? [], next.activeTools),
        context: arrayInOut(prev.contexts ?? [], next.contexts),
        calls: beforeAfter(prev.calls, next.calls),
    };
    const present = Object.entries(changes).filter(([, v]) => v !== undefined);
    return present.length ? Object.fromEntries(present) as FlowChangeUpdate<S> : null;
}
