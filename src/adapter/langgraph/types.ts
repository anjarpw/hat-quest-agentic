import type { BaseMessage } from "@langchain/core/messages";
import { type BaseCheckpointSaver, interrupt } from "@langchain/langgraph";
import type { AgentConfig, HumanDecision, ModelToolSpec } from "../../model.js";
import type { AskHuman, GuardrailInterrupt } from "../../helper/guardrail.js";
import type { ToolCallReply } from "../../helper/call.js";

/** The bit of a LangChain chat model the loop needs (e.g. `ChatAnthropic`, `ChatOpenAI`). */
export interface ToolCallingModel {
    bindTools(tools: ModelToolSpec[]): { invoke(messages: BaseMessage[]): Promise<BaseMessage> };
}

/** The fields of an AI message the loop reads. */
export type ModelReply = BaseMessage & ToolCallReply & {
    usage_metadata?: { total_tokens?: number };
};

/** Default cost of one model reply: its total token count, if the provider reports it. */
export const tokenCost = (reply: BaseMessage) => (reply as ModelReply).usage_metadata?.total_tokens ?? 0;

export interface LangraphProcessOptions {
    /** Required for `ask` verdicts: pausing and resuming a run needs a checkpointer. */
    checkpointer?: BaseCheckpointSaver;
    /** Chat model used in step 3. Without one the run halts at step "llm". */
    model?: ToolCallingModel;
    /** Cost of one model reply, added up for the `maxCost` limit. Defaults to its total tokens. */
    costOf?: (reply: BaseMessage) => number;
}

/** What every node needs besides the run state. */
export interface NodeContext<S> {
    config: AgentConfig<S>;
    options: LangraphProcessOptions;
    /** Control flow tools offered on every turn; built once per process. */
    controlFlowSpecs: ModelToolSpec[];
}

/** `ask` verdicts pause the run via `interrupt`; the resume value is a `HumanDecision`. */
export const askHuman: AskHuman = (payload) => interrupt<GuardrailInterrupt, HumanDecision>(payload);
