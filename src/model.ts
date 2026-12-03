/**
 * Config model for the hat/quest agentic loop wrapper.
 *
 * The config is plain, framework-neutral data (plus function references).
 * Hats and quests are data referred to by name, never graph nodes.
 * The only generic types are P (tool params) and S (session state).
 */

/** Anything with a `parse` that throws on invalid input (zod-compatible). */
export interface Schema<P> {
  parse(input: unknown): P;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

/** What a business process tool returns; merged into session state one at a time. */
export type ToolResult<S> =
  | { status: "failed"; reason?: string } // state unchanged, run continues
  | { status: "patch"; value: Partial<S> } // shallow merge
  | { status: "update"; apply: (prev: Readonly<S>) => Partial<S> } // computed at merge time; sync, no side effects
  | { status: "replace"; value: S }; // becomes the new state

export type ToolRisk = "low" | "medium" | "high";

/** Business process tool: defined by the wrapper's user, changes session state. */
export interface BusinessProcessTool<S, P = any> {
  name: string;
  /** Tells the LLM what the tool does, when to use it and when not to. */
  description: string;
  /** Defines and validates params. Every arg should be described, with units. */
  schema: Schema<P>;
  /**
   * JSON Schema of the params, shown to the LLM (step 3). If omitted, `schema` is handed to the
   * model as is, which works when it is a zod schema.
   */
  jsonSchema?: Record<string, unknown>;
  fn: (params: P, prevState: Readonly<S>) => Promise<ToolResult<S>>;
  /** Tool-specific guardrails (steps 4.1 and 4.3). */
  preTool?: (params: P, state: Readonly<S>) => Promise<GuardrailVerdict>;
  postTool?: (result: ToolResult<S>, state: Readonly<S>) => Promise<GuardrailVerdict>;
  risk?: ToolRisk;
  timeoutMs?: number;
  /** Undo, kept as its own function; never run implicitly. */
  compensate?: (params: P, state: Readonly<S>) => Promise<ToolResult<S>>;
}

/** A tool as handed to the model: `schema` is a JSON Schema object or a zod schema. */
export interface ModelToolSpec {
    name: string;
    description: string;
    schema: unknown;
}

/** Control flow tools, provided by the wrapper. They change hats and the quest checklist. */
export type ControlFlowToolName =
  | "changeHats" // must be called alone, never inside a plan
  | "markQuestAsComplete"
  | "remember"
  | "retrieve";

// ---------------------------------------------------------------------------
// Hats and quests
// ---------------------------------------------------------------------------

/** A role and mindset: a description, a collection of tools, a collection of contexts. */
export interface Hat<S> {
  description: string;
  /** Names of business process tools available while the hat is worn. */
  tools: string[];
  /** Loaders producing context text; several hats worn at once give the union. */
  contexts: Array<(state: Readonly<S>) => Promise<string>>;
}

export interface Quest<S> {
  /** Quests that must be complete before this one can be marked complete. */
  requires: string[];
  /** Advice only; the LLM changes hats freely. */
  hats: string[];
  /** Statements shown to the LLM describing what "done" means. */
  definitionOfDone: string[];
  /** Checked when the LLM proposes completion with markQuestAsComplete. */
  validate: (state: Readonly<S>) => boolean | Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Guardrails
// ---------------------------------------------------------------------------

/** `ask` is the hgive me explanation about const LoopState = Annotation.Root({​uman-in-the-loop tiebreaker (pauses the run until resumed). */
export type GuardrailVerdict =
  | { verdict: "allow" }
  | { verdict: "reject"; reason: string } // breaks the run with the rejecting step and reason
  | { verdict: "ask"; reason: string };

/** What the human answers when a guardrail returns `ask`; passed back when resuming the run. */
export type HumanDecision = { approved: boolean; reason?: string };

/** Why a run stopped early: the step that stopped it (e.g. "query") and the reason. */
export interface RunHalt {
  step: string;
  reason: string;
}

export interface Guardrails<S> {
  /** 1.2 Should we handle this request at all? */
  query?: (query: string) => Promise<GuardrailVerdict>;
  /** 2.2 Is the requested hat valid? */
  hat?: (hats: string[], state: Readonly<S>) => Promise<GuardrailVerdict>;
  /** 4.1 Is this action, including a hat change, allowed with these arguments? */
  preInvocation?: (call: ToolCall, state: Readonly<S>) => Promise<GuardrailVerdict>;
  /** 4.3 Is this result safe to feed back to the LLM? */
  postInvocation?: (call: ToolCall, result: ToolResult<S>, state: Readonly<S>) => Promise<GuardrailVerdict>;
  /** 6.1 Is this answer safe to show the user? */
  output?: (response: string, state: Readonly<S>) => Promise<GuardrailVerdict>;
}

// ---------------------------------------------------------------------------
// Calls, plans and run state
// ---------------------------------------------------------------------------

export type ToolCall = {
  /** The LLM's tool call id, used to answer the call with its result. */
  id?: string;
  name: string;
  args: unknown;
}

export type MemoryUpdate = {
  keys: string[]
  note: string
}
export type Memory = Record<string, string[]>
/** Top-level slots run in parallel; invoke_parallel / invoke_sequential nest. */
export type Plan = Record<string, ToolCall>;

export type CallStatus = "succeeded" | "failed" | "awaiting_approval" | "unresolved";

export interface InvokedCall extends ToolCall {
  status: CallStatus;
}

/** Everything needed to resume. Conversation history is not part of it. */
export interface RunState<S> {
  hats: string[];
  lastCalls: InvokedCall[];
  /** One flag per quest, all false at the start. */
  questChecklist: Record<string, boolean>;
  /** Free-form session state. */
  data: S;
  /** remember/retrieve notes keyed by keyword. */
  memory: Memory
}

// ---------------------------------------------------------------------------
// Resume
// ---------------------------------------------------------------------------

/**
 * Deterministic, LLM-free. Must return a state and call that reflect the tool
 * having just succeeded, or throw (the run then does not start). Safe to run twice.
 * May not alter hats or checklist flags.
 */
export type ResumingCheck<S, P = any> = (
  params: P,
  prevState: Readonly<S>,
  prevCall: Readonly<InvokedCall>,
) => Promise<{ state: S; call: InvokedCall }>;

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface Limits {
  maxSteps?: number;
  maxTimeMs?: number;
  maxCost?: number;
  /** Retries after a schema error in the LLM's tool call or plan. Default 2. */
  maxSchemaRetries?: number;
}

/** What `build()` returns. */
export interface AgentConfig<S> {
  defaultSessionState: S;
  tools: Record<string, BusinessProcessTool<S>>;
  hats: Record<string, Hat<S>>;
  quests: Record<string, Quest<S>>;
  /** Hats worn at the start of a run (step 2.1). */
  initialHats: string[];
  guardrails?: Guardrails<S>;
  limits?: Limits;
  /** Keyed by tool name. */
  resumingCheck?: Record<string, ResumingCheck<S>>;
}
