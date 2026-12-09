// The weather demo, on a local Ollama model, driven by the runner of your choice.
//
//   npm run demo:weather                       the LangGraph runner (or DEMO_RUNNER)
//   npm run demo:weather -- agentic-loop       the framework-free loop
//
// `runWeatherDemo` takes the runner type; src/demo/run.ts and the wizard (src/demo/index.ts) call it.
// The config only names a model ("qwen"); runners.ts decides which Ollama model serves it.

import { weatherConfig } from "./config.js";
import type { WeatherReportState } from "./weather.js";
import { createRunner, readDemoEnv, type RunnerType } from "../runners.js";
import type { Runner } from "../../adapter/contract.js";
import type { LoopMessage } from "../../adapter/propietary/index.js";

/** Each quest's completion, read from the state (there is no quest flag of its own). */
const questsOf = (state: WeatherReportState) =>
    Object.fromEntries(Object.values(weatherConfig.quests).map((q) => [q.name, q.isDone(state)]));

const query =
    "Collect the weather report for every day from 2026-12-01 to 2026-12-07, and list the equipment to bring over those days.";


export async function runWeatherDemo(runnerType: RunnerType): Promise<void> {


    const runner = createRunner<WeatherReportState>(runnerType, weatherConfig, readDemoEnv())

    if (runnerType == 'agentic-loop') {
        let lastHatBeingUsed: string | undefined

        (runner as Runner<WeatherReportState, LoopMessage[]>).setOverridingMessagesForLlmGeneration(async (cs, messages) => {
            if (lastHatBeingUsed == undefined || lastHatBeingUsed !== cs.currentHat) {
                const firstMessage: LoopMessage = { role: "user", content: query }
                return [firstMessage];
            }
            return [...messages]
        })
    }

    let lastState: WeatherReportState | undefined;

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




    const started = Date.now();
    await runner.run(query);

    console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
    console.log("Final state:");
    console.log(lastState ? JSON.stringify(lastState, null, 2) : "  (no state reported)");
    if (lastState) console.log("Quests:", JSON.stringify(questsOf(lastState)));
}
