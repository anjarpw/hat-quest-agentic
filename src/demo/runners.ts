// What the demos share: the settings, and the choice of runner.
//
// A demo's config only names a model ("qwen"); this file decides which Ollama model serves it,
// and which runner (LangGraph, or the framework-free agentic loop) drives the config.

import { existsSync } from "node:fs";
import { ChatOllama } from "@langchain/ollama";
import type { Runner } from "../adapter/contract.js";
import { LangGraphRunner } from "../adapter/langgraph.ts/index.js";
import { AgenticLoopRunner } from "../adapter/propietary/index.js";
import { OllamaLoopModel } from "../adapter/propietary/ollama.js";
import type { Config } from "../models/index.js";

export const runnerTypes = ["langgraph", "agentic-loop"] as const;
export type RunnerType = (typeof runnerTypes)[number];

export const runnerSummaries: Record<RunnerType, string> = {
    "langgraph": "LangGraph state graph, on LangChain's ChatOllama",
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

/** The runner a demo's `runDemo` was asked for: the given type, else DEMO_RUNNER, else LangGraph. */
export function resolveRunnerType(requested?: string): RunnerType {
    const type = requested ?? process.env.DEMO_RUNNER ?? "langgraph";
    if (!isRunnerType(type)) throw new Error(`Unknown runner "${type}"; use one of: ${runnerTypes.join(", ")}`);
    return type;
}

export function createRunner<S>(type: RunnerType, config: Readonly<Config<S>>, env: DemoEnv): Runner<S, any> {
    console.log(
        `Runner: ${type}. Model: qwen=${env.modelQwen} (context ${env.numCtx}, thinking ${env.think ? "on" : "off"})`,
    );
    switch (type) {
        case "langgraph":
            return new LangGraphRunner<S>(config, {
                "qwen": new ChatOllama({ model: env.modelQwen, temperature: 0, numCtx: env.numCtx, think: env.think }),
            });
        case "agentic-loop":
            return new AgenticLoopRunner<S>(config, {
                "qwen": new OllamaLoopModel({ model: env.modelQwen, temperature: 0, numCtx: env.numCtx, think: env.think }),
            });
    }
}
