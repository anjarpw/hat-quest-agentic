import type { AgenticMessage, Config, ControlState } from "../models/index.js"

export interface Runner<S> {
    /** Runs the agent for the query; changes go to the registered listeners. Settles when the run ends. */
    run(query: string): Promise<void>
}




export type RunnerConfig<S> = Config<S> & {
    /** The messages to send the model for the next round, built from the control state. */
    composingLlmMessage: (controlState: Readonly<ControlState<S>>) => Promise<AgenticMessage[]>
    /** Called after each round (the model's reply and its tool calls); may rewrite the control state, e.g. to trim the history. */
    onSingleLoopCompleted?: (controlState: Readonly<ControlState<S>>) => ControlState<S>
    /** Every change to the control state, and every tool call, as it happens. */
    onStream?: (data: FlowChangeUpdate<S>) => void

    getModelByHat<TModel>(hat: string): TModel
}

export abstract class BaseRunner<S, InternalMessage> implements Runner<S> {
    protected controlState: ControlState<S>

    constructor(
        protected readonly config: RunnerConfig<S>,
    ) {
        this.controlState = {
            memos: [],
            historicalMessages: [],
            state: JSON.parse(JSON.stringify(config.initialState)),
            currenthat: config.initialhat,
        }
    }

    protected async handleMessagesForLlm(): Promise<InternalMessage[]> {
        const toSend = await this.config.composingLlmMessage(this.controlState)
        return toSend.map((m) => this.toInternalMessage(m))
    }

    public abstract run(query: string): Promise<void>

    protected abstract fromInternalMessage(i: InternalMessage): AgenticMessage
    protected abstract toInternalMessage(i: AgenticMessage): InternalMessage
}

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
        hat: string,
        toolName: string,
        params: unknown,
        /** What the model thought or wrote before making this call; on the first call of a reply only. */
        reasoning?: string
    }
    | {
        type: "response",
        id: string,
        hat: string,
        toolName: string,
        response: string
    }

export type FlowChangeUpdate<S> = Partial<{
    [K in keyof ControlState<S>]: ParamChanges<ControlState<S>[K]>
} & {
    toolCalls: ToolCallEvent[]
}>