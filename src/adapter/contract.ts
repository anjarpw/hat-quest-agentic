import type { InvokedCall, Memory, RunHalt } from "../model.js"

export interface Runner<S> {
    /**
     * Starts a run for the query. Streaming starts on the next microtask, so set `onStream`
     * on the returned handle right away to receive every change. `promise` settles when the run ends.
     */
    run(query: string): RunHandle<S>
}

export interface RunHandle<S> {
    promise: Promise<void>
    onStream: ((data: FlowChangeUpdate<S>) => void)
}

export type StateChanges<T> =
    | {
        type: "before-after",
        before: T | undefined,
        after: T | undefined
    }
    | {
        type: "patch",
        patch: Partial<T>
    }
    | (T extends string ? {
        type: "append-string",
        appendedString: string
    } : never)
    | (T extends readonly (infer U)[] ? ArrayOps<U> : never)
    | {
        type: "increment"
    }

export type ArrayOps<U> = {
    type: "array-in-out",
    takenOut: U[],
    takenIn: U[],
}

export type FlowChangeUpdate<S> = Partial<{
    data: StateChanges<S>
    checklist: StateChanges<Record<string, boolean>>
    memory: StateChanges<Memory>
    halt: StateChanges<RunHalt>
    activeTools: StateChanges<string[]>
    context: StateChanges<string[]>
    calls: StateChanges<InvokedCall[]>
}>