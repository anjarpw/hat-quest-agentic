import { answered } from "./nodes.js";
import type { LoopState } from "./state.js";

/** After step 1: stop if the query was not accepted. */
export const routeAfterAcceptQuery = <S>(state: LoopState<S>): "adjustHat" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "adjustHat";

/** After step 2.1/2.2: stop if the hat change was refused. */
export const routeAfterAdjustHat = <S>(state: LoopState<S>): "loadHatTools" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "loadHatTools";

/** After step 2.3: stop if loading tools or contexts failed. */
export const routeAfterLoadHatTools = <S>(state: LoopState<S>): "prepareLlm" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "prepareLlm";

/** After step 3 setup: stop if there is no model to call. */
export const routeAfterPrepareLlm = <S>(state: LoopState<S>): "llm" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "llm";

/**
 * After a step 3 attempt: stop on a halt, try again after an invalid reply, finish on a plain-text answer,
 * else run the picked calls. The model is told to answer once it is finished (every quest done).
 */
export const routeAfterLlm = <S>(state: LoopState<S>): "llm" | "preToolGuardrail" | "prepareResponse" =>
    state.halt ? "prepareResponse"
        // Checked before `answered`: a failed attempt leaves `calls` as it was.
        : state.failedAttempts > 0 ? "llm"
        : answered(state) ? "prepareResponse"
        : "preToolGuardrail";

/** After step 4.1: stop if a call was refused, else run the tools. */
export const routeAfterPreToolGuardrail = <S>(state: LoopState<S>): "invokeTools" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "invokeTools";

/** After step 4.3: stop if a result was refused, else merge the results. */
export const routeAfterPostToolGuardrail = <S>(state: LoopState<S>): "mergeResults" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "mergeResults";

/** After step 5: loop back to step 2 for the next turn; stop on a halt (a limit was hit). */
export const routeAfterRepeat = <S>(state: LoopState<S>): "adjustHat" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "adjustHat";
