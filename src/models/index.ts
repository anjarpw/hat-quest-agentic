import type { Hat, Quest } from "./misc.js";
import type { PostCheckParams, Tool, ToolResult } from "./tools.js";
export * from './misc.js'
export * from './tools.js'

export type Config<S> = {
  hats: Record<string, Hat<S>>; // keyed by hat name
  quests: Record<string, Quest<S>>; // keyed by quest name
  initialState: S;
  initialHatName: string;
  tools: Record<string, Tool<any, S>>; // keyed by tool name; each tool has its own params type
  stateSchema?: object; // JSON Schema of S, its descriptions explaining each field to the LLM
};

export type Memo = {
    tags: string[]
    message: string
    hatNames?: string[]
} 

export type BaseControlState<S> = {
    state:S
    memos: Memo[]
    currentHat: string
    questsInCheck: Record<string, boolean>

}

export type ControlState<S> = BaseControlState<S> & {
    invocationHistory: Readonly<PostCheckParams<any, S>>[]
    configRef: Readonly<Config<S>>
}

export type ControlTool<P> = {
  name: string;
  description: string;
  paramsSchema: object;
  invoke: (params: P, prevState: Readonly<ControlState<any>>) => Promise<ControlState<any>>;
}