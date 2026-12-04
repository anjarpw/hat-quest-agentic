import { answered } from "./nodes.js";
import type { LoopState } from "./state.js";

/** After step 1: stop if the query was not accepted. */
export const routeAfterAcceptQuery = <S>(state: LoopState<S>): "adjustHat" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "adjustHat";

/** After step 2: stop if the hat change was refused or loading failed. */
export const routeAfterAdjustHat = <S>(state: LoopState<S>): "llm" | "prepareResponse" =>
    state.halt ? "prepareResponse" : "llm";

/**
 * After step 5: loop back to step 2 while the model keeps calling tools; stop on a halt or a plain-text answer.
 * The model is told to answer once it is finished (every quest done); the limits stop it otherwise.
 */
export const routeAfterRepeat = <S>(state: LoopState<S>): "adjustHat" | "prepareResponse" =>
    state.halt || answered(state) ? "prepareResponse" : "adjustHat";
