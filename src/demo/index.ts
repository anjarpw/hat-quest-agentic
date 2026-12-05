// Runs the FamilyMart demo through the LangGraph runner, on local Ollama models.
//
//   npm run demo
//
// The config only names models ("qwen", "llama"); this file decides which Ollama model serves each.
// Override with DEMO_MODEL_QWEN / DEMO_MODEL_LLAMA, e.g. DEMO_MODEL_QWEN=qwen3-coder:30b.

import { ChatOllama } from "@langchain/ollama";
import { LangGraphRunner } from "../adapter/langgraph.ts/index.js";
import type { ControlState } from "../models/index.js";
import { martConfig } from "./config.js";
import { narrate, type MartState } from "./mart.js";

const ollama = (model: string) => new ChatOllama({ model, temperature: 0 });

const llmModels = {
    "qwen": ollama(process.env.DEMO_MODEL_QWEN ?? "lfm3:1.7b"),
    "llama": ollama(process.env.DEMO_MODEL_LLAMA ?? "lfm3:1.7b"),
};

/** The LangGraph runner, printing the context each time a different hat is put on. */
class DemoRunner extends LangGraphRunner<MartState> {
    private lastHat: string | undefined;

    override async generateContext(state: ControlState<MartState>): Promise<string> {
        const context = await super.generateContext(state);
        if (state.currentHat !== this.lastHat) {
            this.lastHat = state.currentHat;
            const indented = context.replace(/^/gm, "  │ ");
            console.log(`
  ┌ context for the ${state.currentHat} hat
${indented}
  └`);
        }
        return context;
    }
}

const runner = new DemoRunner(martConfig, llmModels);

let lastState: MartState | undefined;

// Each successful Mart call narrates itself (see Mart's narrator), and DemoRunner prints each new hat's context,
// so the stream only reports hats, quests and memos.
runner.registerStream((change) => {
    if (change.currentHat?.type === "before-after") {
        console.log(`\n🎩 hat: ${change.currentHat.before ?? "-"} -> ${change.currentHat.after}`);
    }
    if (change.state?.type === "before-after" && change.state.after) lastState = change.state.after;
    if (change.questsInCheck?.type === "before-after") {
        console.log("  📜 quests marked:", JSON.stringify(change.questsInCheck.after));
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
const lastEntry = lastState?.activityLog.at(-1);
console.log("Basket:", JSON.stringify(lastState?.basket));
console.log("Last action:", lastState && lastEntry ? narrate(lastState, lastEntry) : "none");
