import type { ArrayOps, FlowChangeUpdate, StateChanges } from "../contract.js";
import type { LoopState } from "./state.js";

/** A run state snapshot, as `graph.stream(..., { streamMode: "values" })` yields it. */
export type LoopSnapshot<S> = Partial<LoopState<S>>;

/** Structural equality for plain state values; null and undefined both mean "not set". */
const same = (a: unknown, b: unknown) =>
    (a ?? undefined) === (b ?? undefined) || JSON.stringify(a) === JSON.stringify(b);

const beforeAfter = <T>(before: T | null | undefined, after: T | null | undefined): StateChanges<T> =>
    ({ type: "before-after", before: before ?? undefined, after: after ?? undefined });

/** Items removed and added between two lists. */
const arrayInOut = <U>(before: U[] = [], after: U[] = []): ArrayOps<U> => ({
    type: "array-in-out",
    takenOut: before.filter((x) => !after.some((y) => same(x, y))),
    takenIn: after.filter((x) => !before.some((y) => same(x, y))),
});

/** The keys whose value changed, with their new value; null when nothing changed. */
const patchOf = <T extends Record<string, unknown>>(before: T = {} as T, after: T = {} as T): Partial<T> | null => {
    const patch: Partial<T> = {};
    for (const key of Object.keys(after) as Array<keyof T>) {
        if (!same(before[key], after[key])) patch[key] = after[key];
    }
    return Object.keys(patch).length ? patch : null;
};

const stepsChange = (before: number | undefined, after: number | undefined): StateChanges<number> =>
    before !== undefined && after === before + 1 ? { type: "increment" } : beforeAfter(before, after);

const responseChange = (before: string | undefined, after: string | undefined): StateChanges<string> =>
    before && after?.startsWith(before)
        ? { type: "append-string", appendedString: after.slice(before.length) }
        : beforeAfter(before, after);

/**
 * What changed between two snapshots of the run state, as a `FlowChangeUpdate`.
 * With no previous snapshot every set field is reported as new. Empty when nothing changed.
 */
export function diffLoopState<S>(prev: LoopSnapshot<S> | undefined, next: LoopSnapshot<S>): FlowChangeUpdate<S> {
    const p: LoopSnapshot<S> = prev ?? {};
    const update: FlowChangeUpdate<S> = {};

    if (!same(p.data, next.data)) update.data = beforeAfter(p.data, next.data);
    const checklist = patchOf(p.checklist, next.checklist);
    if (checklist) update.checklist = { type: "patch", patch: checklist };
    const memory = patchOf(p.memory, next.memory);
    if (memory) update.memory = { type: "patch", patch: memory };
    if (!same(p.halt, next.halt)) update.halt = beforeAfter(p.halt, next.halt);

    const activeTools = arrayInOut(p.activeTools, next.activeTools);
    if (activeTools.takenIn.length || activeTools.takenOut.length) update.activeTools = activeTools;
    const context = arrayInOut(p.contexts, next.contexts);
    if (context.takenIn.length || context.takenOut.length) update.context = context;

    if (!same(p.calls, next.calls)) update.calls = beforeAfter(p.calls, next.calls);
    if (p.steps !== next.steps) update.steps = stepsChange(p.steps, next.steps);
    if (p.response !== next.response) update.response = responseChange(p.response, next.response);

    return update;
}

export const isEmptyChange = <S>(update: FlowChangeUpdate<S>) => Object.keys(update).length === 0;
