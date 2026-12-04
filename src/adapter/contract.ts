import type { InvokedCall, Memory, RunHalt } from "../model.js"

export interface Runner<S> {
    /** Adds a listener that receives every change of state of every later run. */
    registerStream(onStreamFn: OnStreamFn<S>): void

    /** Runs the agent for the query; changes go to the registered listeners. Settles when the run ends. */
    run(query: string): Promise<void>
}

export type OnStreamFn<S> = (data: FlowChangeUpdate<S>) => void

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
    /** Model turns taken; streamed as an `increment` when a turn starts. */
    steps: StateChanges<number>
    response: StateChanges<string>
}>