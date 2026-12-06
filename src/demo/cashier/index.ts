// Runs the FamMart demo through the LangGraph runner, on local Ollama models.
//
//   npm run demo
//
// The config only names models ("qwen", "llama"); this file decides which Ollama model serves each.
// Settings come from .env (see .env.sample) or the shell, e.g. DEMO_MODEL_QWEN=qwen3-coder:30b.

import { existsSync } from "node:fs";
import { ChatOllama } from "@langchain/ollama";
import { LangGraphRunner } from "../../adapter/langgraph.ts/index.js";
import type { ControlState } from "../../models/index.js";
import { martConfig } from "./config.js";
import type { MartState } from "./mart.js";

/** Each quest's completion, read from the state (there is no quest flag of its own). */
const questsOf = (state: MartState) =>
    Object.fromEntries(Object.values(martConfig.quests).map((q) => [q.name, q.isDone(state)]));

// Variables already set in the shell win over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

const env = {
    modelQwen: process.env.DEMO_MODEL_QWEN || "lfm3:1.7b",
    modelLlama: process.env.DEMO_MODEL_LLAMA || "lfm3:1.7b",
    // Ollama's default window (4096 tokens) is shared by prompt and reply; the hat context plus tool schemas
    // alone take ~1800, so a thinking model runs out before it gets to a tool call.
    numCtx: Number(process.env.DEMO_NUM_CTX) || 16384,
    // Off makes thinking models answer straight away with tool calls.
    think: process.env.DEMO_THINK === "1",
};

const ollama = (model: string) => new ChatOllama({ model, temperature: 0, numCtx: env.numCtx, think: env.think });

const llmModels = {
    "qwen": ollama(env.modelQwen),
    "llama": ollama(env.modelLlama),
};
console.log(`Models: qwen=${env.modelQwen}, llama=${env.modelLlama} (context ${env.numCtx}, thinking ${env.think ? "on" : "off"})`);

/** The LangGraph runner, printing the context each time a different hat is put on. */
class DemoRunner extends LangGraphRunner<MartState> {
    private lastHat: string | undefined;

    override async generateContext(state: ControlState<MartState>): Promise<string> {
        const context = await super.generateContext(state);
        if (state.currentHat !== this.lastHat) {
            this.lastHat = state.currentHat;
            const indented = context.replace(/^/gm, "  │ ");
//             console.log(`
//   ┌ context for the ${state.currentHat} hat
// ${indented}
//   └`);
        }
        return context;
    }
}

const runner = new DemoRunner(martConfig, llmModels);

let lastState: MartState | undefined;

// Each successful Mart call narrates itself (see Mart's narrator), and DemoRunner prints each new hat's context;
// the stream reports hats, tool calls with their replies, quests and memos.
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

const query =
    "Serve the customer at the counter: they brought a bottle of mineral water and a bag of potato chips, " +
    "and ask for a caffe latte and a chicken bento. They pay with a Rp 100,000 note.";

const started = Date.now();
await runner.run(query);

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
console.log("Final state:");
console.log(lastState ? JSON.stringify(lastState, null, 2) : "  (no state reported)");
if (lastState) console.log("Quests:", JSON.stringify(questsOf(lastState)));
