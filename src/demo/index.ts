// Runs the FamilyMart demo through the LangGraph runner, on local Ollama models.
//
//   npm run demo
//
// The config only names models (qwen2.5, llama3.1); this file decides which Ollama model serves each.
// Override with DEMO_MODEL_QWEN / DEMO_MODEL_LLAMA, e.g. DEMO_MODEL_LLAMA=llama3.2:3b.

import { ChatOllama } from "@langchain/ollama";
import { LangGraphRunner } from "../adapter/langgraph.ts/index.js";
import { martConfig } from "./config.js";
import type { MartState } from "./mart.js";

const ollama = (model: string) => new ChatOllama({ model, temperature: 0 });

const llmModels = {
    "qwen": ollama(process.env.DEMO_MODEL_QWEN ?? "qwen3.5:2b"),
    "llama": ollama(process.env.DEMO_MODEL_LLAMA ?? "llama3.2:3b"),
};

const runner = new LangGraphRunner<MartState>(martConfig, llmModels);

let lastState: MartState | undefined;
let logged = 0;

runner.registerStream((change) => {
    if (change.currentHat?.type === "before-after") {
        console.log(`\n🎩 hat: ${change.currentHat.before ?? "-"} -> ${change.currentHat.after}`);
    }
    if (change.state?.type === "before-after" && change.state.after) {
        lastState = change.state.after;
        for (const entry of lastState.activityLog.slice(logged)) console.log("  ✔", JSON.stringify(entry));
        logged = lastState.activityLog.length;
    }
    if (change.questsInCheck?.type === "before-after") {
        console.log("  📜 quests marked:", JSON.stringify(change.questsInCheck.after));
    }
    if (change.memos?.type === "array-in-out") {
        for (const m of change.memos.takenIn) console.log(`  📝 [${m.tags.join(", ")}] ${m.message}`);
    }
});

const query =
    "Serve the customer at the counter: they brought a bottle of water (MN-WATER) and a bag of chips (SN-CHIPS), " +
    "and ask for a latte (CF-LATTE) and a chicken bento (FD-BENTO). They pay with a Rp 100,000 note.";

const started = Date.now();
await runner.run(query);

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
console.log("Basket:", JSON.stringify(lastState?.basket));
console.log("Last action:", JSON.stringify(lastState?.activityLog.at(-1)));
