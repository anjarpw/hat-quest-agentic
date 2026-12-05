import type { Hat, Quest } from "./misc.js";
import type { PostCheckParams, Tool, ToolResult } from "./tools.js";
export * from './misc.js'
export * from './tools.js'

export type Config<S> = {
  hats: Record<string, Hat>; // keyed by hat name
  quests: Record<string, Quest<S>>; // keyed by quest name
  initialState: S;
  initialHatName: string;
  tools: Record<string, Tool<any, S>>; // keyed by tool name; each tool has its own params type
};

export type Memo = {
    tags: string[]
    message: string
    hatNames?: string[]
} 
export type StateWrapper<S> = {
    state:S
    memos: Memo[]
    invocationHistory: Readonly<PostCheckParams<any, S>>[]
    currentHat: string
    questsInCheck: Record<string, boolean>
    configRef: Readonly<Config<S>>
    getContext(): string
}

export type SystemTool<P> = {
  name: string;
  description: string;
  paramsSchema: object;
  invoke: (params: P, prevState: Readonly<StateWrapper<any>>) => Promise<StateWrapper<any>>;
}