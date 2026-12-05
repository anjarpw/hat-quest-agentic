
export type ToolResult<S> =
  | { status: "failed"; reason: string }
  | { status: "success:patch"; value: Partial<S> }
  | { status: "success:update"; apply: (prev: Readonly<S>) => Partial<S> }
  | { status: "success:replace"; value: S };


export type ToolInvocationVerdict =
  | { verdict: "allow" }
  | { verdict: "reject"; reason: string }
  | { verdict: "ask"; question: string }; // escalate to HITL

export type PreCheckParams<P, S> = {
  toolName: string
  params: Readonly<P>;
  state: Readonly<S>;
  hatName: string;
};

export type PostCheckParams<P, S> = {
  toolName: string
  params: Readonly<P>;             // same as in the pre-check
  hatName: string;                 // the hat the tool was called under
  stateBefore: Readonly<S>;        // just before this result is merged
  stateAfter: Readonly<S>;         // just after, computed by the core
  result: Readonly<ToolResult<S>>; // status, and the reason if it failed
}

export type PreCheck<P, S> = (input: Readonly<PreCheckParams<P, S>>) => Promise<ToolInvocationVerdict>;
export type PostCheck<P, S> = (input: Readonly<PostCheckParams<P, S>>) => Promise<ToolInvocationVerdict>;
  
export type Tool<P, S> = {
  name: string;
  description: string;
  paramsSchema: object;             // JSON Schema, so the LLM knows the arguments
  preChecks?: PreCheck<P, S>[];     // step 5.1
  invoke: (params: P, prevState: Readonly<S>) => Promise<ToolResult<S>>;
  postChecks?: PostCheck<P, S>[];   // step 5.3
}

