// Runs the cashier demo through the LangGraph runner, on a local Ollama model.
//
//   npm run demo:cashier
//
// The config only names a model ("qwen"); this file decides which Ollama model serves it.
// Settings come from .env (see .env.sample) or the shell, e.g. DEMO_MODEL_QWEN=qwen3-coder:30b.

import { existsSync } from "node:fs";
import { ChatOllama } from "@langchain/ollama";
import { LangGraphRunner } from "../../adapter/langgraph.ts/index.js";
import { cashierConfig } from "./config.js";
import type { MartState } from "./mart.js";

/** Each quest's completion, read from the state (there is no quest flag of its own). */
const questsOf = (state: MartState) =>
    Object.fromEntries(Object.values(cashierConfig.quests).map((q) => [q.name, q.isDone(state)]));

// Variables already set in the shell win over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

const env = {
    modelQwen: process.env.DEMO_MODEL_QWEN || "lfm3:1.7b",
    // Ollama's default window (4096 tokens) is shared by prompt and reply; the hat context plus tool schemas
    // take a good part of it, so a thinking model can run out before it gets to a tool call.
    numCtx: Number(process.env.DEMO_NUM_CTX) || 16384,
    // Off makes thinking models answer straight away with tool calls.
    think: process.env.DEMO_THINK === "1",
};

const llmModels = {
    "qwen": new ChatOllama({ model: env.modelQwen, temperature: 0, numCtx: env.numCtx, think: env.think }),
};
console.log(`Model: qwen=${env.modelQwen} (context ${env.numCtx}, thinking ${env.think ? "on" : "off"})`);

const runner = new LangGraphRunner<MartState>(cashierConfig, llmModels);

let lastState: MartState | undefined;

// The stream reports hats, tool calls with their replies, quests and memos.
runner.registerStream((change) => {
    if (change.currentHat?.type === "before-after") {
        console.log(`\n🎩 hat: ${change.currentHat.before ?? "-"} -> ${change.currentHat.after}`);
    }
    for (const event of change.toolCalls ?? []) {
        if (event.type === "call") {
            if (event.reasoning) console.log(`  💡 ${event.reasoning.replace(/\n/g, "\n     ")}`);
            console.log(`  🔧 ${event.toolName}(${JSON.stringify(event.params)})`);
        } else console.log(`    ↩️  ${event.toolName}: ${event.response.replace(/\n/g, "\n     ")}`);
    }
    if (change.state?.type === "before-after" && change.state.after) {
        const before = JSON.stringify(lastState ? questsOf(lastState) : undefined);
        lastState = change.state.after;
        const after = JSON.stringify(questsOf(lastState));
        if (after !== before) console.log("  📜 quests:", after);
    }
    if (change.memos?.type === "array-in-out") {
        for (const m of change.memos.takenIn) console.log(`  📝 [${m.tags.join(", ")}] ${m.message}`);
    }
});

// Two coffees (different kinds), one meal and two others.
const query =
    "Hi! I'd like an iced caffe latte with oat milk and vanilla syrup, and a hot americano with less sugar. " +
    "Also one chicken bento with chopsticks, a mineral water and two chocolate bars. That's all, thanks.";

const started = Date.now();
await runner.run(query);

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
console.log("Final basket:");
if (lastState) {
    for (const line of lastState.basket) {
        console.log(`  ${line.id} ${line.sku} x${line.quantity} [${line.status}] ${JSON.stringify(line.selectedOptions)}`);
    }
    console.log("Quests:", JSON.stringify(questsOf(lastState)));
} else console.log("  (no state reported)");
