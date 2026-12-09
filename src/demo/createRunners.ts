// What the demos share: the settings, and the choice of runner.
//
// A demo's config names no model; this file decides which Ollama model serves the hats,
// and which runner drives the config.

import { existsSync } from "node:fs";
import type { FlowChangeUpdate, Runner } from "../adapter/contract.js";
import { PropietaryRunner } from "../adapter/propietary/index.js";
import { OllamaLoopModel } from "../adapter/propietary/ollama.js";
import type { AgenticMessage, Config, ControlState } from "../models/index.js";
import { generateContextByDefault } from "../helper/contextGenerator.js";

export const runnerTypes = ["agentic-loop"] as const;
export type RunnerType = (typeof runnerTypes)[number];

export const runnerSummaries: Record<RunnerType, string> = {
    "agentic-loop": "plain call-the-llm / run-the-tools loop, no framework",
};

export function isRunnerType(value: string | undefined): value is RunnerType {
    return runnerTypes.includes(value as RunnerType);
}

export type DemoEnv = { modelQwen: string; numCtx: number; think: boolean };

/** Settings come from .env (see .env.sample) or the shell, e.g. DEMO_MODEL_QWEN=qwen3-coder:30b. */
export function readDemoEnv(): DemoEnv {
    // Variables already set in the shell win over the file.
    if (existsSync(".env")) process.loadEnvFile(".env");
    return {
        modelQwen: process.env.DEMO_MODEL_QWEN || "lfm3:1.7b",
        // Ollama's default window (4096 tokens) is shared by prompt and reply; the hat context plus tool schemas
        // take a good part of it, so a thinking model can run out before it gets to a tool call.
        numCtx: Number(process.env.DEMO_NUM_CTX) || 16384,
        // Off makes thinking models answer straight away with tool calls.
        think: process.env.DEMO_THINK === "1",
    };
}

/** The runner a demo's `runDemo` was asked for: the given type, else DEMO_RUNNER, else the agentic loop. */
export function resolveRunnerType(requested?: string): RunnerType {
    const type = requested ?? process.env.DEMO_RUNNER ?? "agentic-loop";
    if (!isRunnerType(type)) throw new Error(`Unknown runner "${type}"; use one of: ${runnerTypes.join(", ")}`);
    return type;
}

export function createRunner<S>(
    type: RunnerType,
    config: Readonly<Config<S>>,
    env: DemoEnv,
    onStream: (data: FlowChangeUpdate<S>) => void,
): Runner<S> {
    console.log(
        `Runner: ${type}. Model: qwen=${env.modelQwen} (context ${env.numCtx}, thinking ${env.think ? "on" : "off"})`,
    );
    switch (type) {
        case "agentic-loop":
            // every hat is served by the same Ollama model
            const model = new OllamaLoopModel({ model: env.modelQwen, temperature: 0, numCtx: env.numCtx, think: env.think });
            let currentHat = config.initialhat
            return new PropietaryRunner<S>({
                ...config,
                // the hat's context as the system message, then the history without memos (they are in the context already)
                composingLlmMessage: async (cs: Readonly<ControlState<S>>): Promise<AgenticMessage[]> => {
                    const context = await generateContextByDefault(cs, config, config.stateSchema ?? {});
                    const userContext = cs.historicalMessages.filter(x => x.role == "user")
                    const nonUserContext = cs.historicalMessages.filter(x => x.role != "user")
                    return [...userContext, ...context, ...nonUserContext];
                },
                onStream,
                onSingleLoopCompleted: (controlState: Readonly<ControlState<S>>) => {
                    if (controlState.currenthat != currentHat) {
                        currentHat = controlState.currenthat
                        const newState = {
                            ...controlState,
                            historicalMessages: controlState.historicalMessages.filter(x => x.hat == currentHat || x.role == "user")
                        }
                        return newState
                    }
                    return controlState
                },
                getModelByHat: <TModel>() => model as TModel,
            });
    }
}
