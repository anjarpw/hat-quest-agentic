import type { BaseControlState, ControlState, Memo } from "../models/index.js"

export type OverridingMessagesForLlmGenerationFn<S,TContextTypes extends any[]> =  (state: ControlState<S>, cumulativeContext: Readonly<TContextTypes>) =>  Promise<TContextTypes>
export interface Runner<S, TContextTypes extends any[]> {

    /** Adds a listener that receives every change of state of every later run. */
    registerStream(onStreamFn: OnStreamFn<S>): void


    getHatBasedContext(state: ControlState<S>): Promise<string>


    setOverridingMessagesForLlmGeneration(fn: OverridingMessagesForLlmGenerationFn<S,TContextTypes>): void


    /** Runs the agent for the query; changes go to the registered listeners. Settles when the run ends. */
    run(query: string): Promise<void>
}

export type OnStreamFn<S> = (data: FlowChangeUpdate<S>) => void

export type ParamChanges<T> =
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

/** A tool call the model made, then the reply it got back; the two share the id. */
export type ToolCallEvent =
    | {
        type: "call",
        id: string,
        hatName: string,
        toolName: string,
        params: unknown,
        /** What the model thought or wrote before making this call; on the first call of a reply only. */
        reasoning?: string
    }
    | {
        type: "response",
        id: string,
        hatName: string,
        toolName: string,
        response: string
    }

export type FlowChangeUpdate<S> = Partial<{
    [K in keyof BaseControlState<S>]: ParamChanges<BaseControlState<S>[K]>
} & {
    toolCalls: ToolCallEvent[]
}>