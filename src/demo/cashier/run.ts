// The cashier demo, on a local Ollama model, driven by the runner of your choice.
//
//   npm run demo:cashier                       the agentic-loop runner (or DEMO_RUNNER)
//   npm run demo:cashier -- agentic-loop       the framework-free loop (agentic-loop)
//
// `runCashierDemo` takes the runner type; src/demo/run.ts and the wizard (src/demo/index.ts) call it.
// The config only names a model ("qwen"); runners.ts decides which Ollama model serves it.

import { cashierConfig } from "./config.js";
import type { MartState } from "./mart.js";
import { createRunner, readDemoEnv, type RunnerType } from "../createRunners.js";

/** Each quest's completion, read from the state (there is no quest flag of its own). */
const questsOf = (state: MartState) =>
    Object.fromEntries(Object.values(cashierConfig.quests).map((q) => [q.name, q.isDone(state)]));

// Two coffees (different kinds), one meal and two others.
const query =
    "Hi! I'd like an iced caffe latte with oat milk and vanilla syrup, and a hot americano with less sugar. " +
    "Also one chicken bento with chopsticks, a mineral water and two chocolate bars. That's all, thanks.";

export async function runCashierDemo(runnerType: RunnerType): Promise<void> {

    let lastState: MartState | undefined;

    // The stream reports hats, tool calls with their replies, quests and memos.
    const runner = createRunner<MartState>(runnerType, cashierConfig, readDemoEnv(), (change) => {
        if (change.currenthat?.type === "before-after") {
            console.log(`\n🎩 hat: ${change.currenthat.before ?? "-"} -> ${change.currenthat.after}`);
        }
        for (const event of change.toolCalls ?? []) {
            if (event.type === "call") {
                if (event.reasoning) console.log(`  💡 ${event.reasoning.replace(/\n/g, "\n     ")}`);
                console.log(`  🔧 ${event.toolName}(${JSON.stringify(event.params)})`);
            } else console.log(`    ↩️  ${event.toolName}: ${event.response.replace(/\n/g, "\n     ")}`);
        }
        if (change.state?.type === "before-after" && change.state.after !== undefined) {
            const before = JSON.stringify(lastState ? questsOf(lastState) : undefined);
            lastState = change.state.after;
            const after = JSON.stringify(questsOf(lastState));
            if (after !== before) console.log("  📜 quests:", after);
        }
        if (change.historicalMessages?.type === "array-in-out") {
            for (const m of change.historicalMessages.takenIn) {
                if (m.role === "memo") console.log(`  📝 [${m.content.tags.join(", ")}] ${m.content.message}`);
            }
        }
    });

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
}
