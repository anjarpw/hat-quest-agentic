// A small wizard to pick the demo to run, and the settings to run it with.
//
//   npm run demo                 asks everything
//   npm run demo -- weather      skips the first question (the demo's name)
//   npm run demo -- weather agentic-loop   skips the runner question too
//
// The demo takes the runner type as an argument and reads its other settings from DEMO_* variables,
// so those answers are handed over as variables.
// Press Enter at a question to take the default shown in brackets.

import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { demos, type Demo } from "./catalog.js";
import { isRunnerType, runnerSummaries, runnerTypes, type RunnerType } from "./createRunners.js";

// Variables already set in the shell win over the file; the demo reads the file the same way.
if (existsSync(".env")) process.loadEnvFile(".env");

const rl = createInterface({ input: process.stdin, output: process.stdout });
// Closing the input (Ctrl+Z / Ctrl+D) or pressing Ctrl+C leaves the wizard.
rl.on("SIGINT", () => cancel());
rl.on("close", () => cancel());

function cancel(): never {
    console.log("\nCancelled.");
    process.exit(130);
}

async function ask(question: string, fallback?: string): Promise<string> {
    const answer = (await rl.question(fallback === undefined ? `${question} ` : `${question} [${fallback}] `)).trim();
    return answer || fallback || "";
}

async function pickDemo(requested: string | undefined): Promise<Demo> {
    if (requested) {
        const demo = demos.find((d) => d.name === requested);
        if (demo) return demo;
        console.log(`There is no demo "${requested}".\n`);
    }
    console.log("Which demo do you want to run?\n");
    demos.forEach((d, i) => console.log(`  ${i + 1}) ${d.name.padEnd(8)} ${d.summary}`));
    console.log();
    for (;;) {
        const answer = (await ask("Number or name:", "1")).toLowerCase();
        const demo = demos[Number(answer) - 1] ?? demos.find((d) => d.name === answer);
        if (demo) return demo;
        console.log(`  "${answer}" is not one of the demos.`);
    }
}

async function pickRunner(requested: string | undefined): Promise<RunnerType> {
    if (requested) {
        if (isRunnerType(requested)) return requested;
        console.log(`There is no runner "${requested}".\n`);
    }
    const fallback = isRunnerType(process.env.DEMO_RUNNER) ? process.env.DEMO_RUNNER : runnerTypes[0];
    console.log("Which runner should drive it?\n");
    runnerTypes.forEach((r, i) => console.log(`  ${i + 1}) ${r.padEnd(13)} ${runnerSummaries[r]}`));
    console.log();
    for (;;) {
        const answer = (await ask("Number or name:", fallback)).toLowerCase();
        const runner = runnerTypes[Number(answer) - 1] ?? (isRunnerType(answer) ? answer : undefined);
        if (runner) return runner;
        console.log(`  "${answer}" is not one of the runners.`);
    }
}

async function askYesNo(question: string, fallback: boolean): Promise<boolean> {
    for (;;) {
        const answer = (await ask(`${question} (y/n)`, fallback ? "y" : "n")).toLowerCase();
        if (answer === "y" || answer === "yes") return true;
        if (answer === "n" || answer === "no") return false;
        console.log("  Please answer y or n.");
    }
}

async function askPositiveInt(question: string, fallback: number): Promise<number> {
    for (;;) {
        const answer = await ask(question, String(fallback));
        const n = Number(answer);
        if (Number.isInteger(n) && n > 0) return n;
        console.log("  Please give a whole number above 0.");
    }
}

const demo = await pickDemo(process.argv[2]);
const runnerType = await pickRunner(process.argv[3]);

console.log(`\n${demo.name}: settings (Enter keeps the default)\n`);
const model = await ask("Ollama model:", process.env.DEMO_MODEL_QWEN || "lfm3:1.7b");
const numCtx = await askPositiveInt("Context window in tokens:", Number(process.env.DEMO_NUM_CTX) || 16384);
const think = await askYesNo("Let the model think before answering?", process.env.DEMO_THINK === "1");

rl.removeAllListeners("close"); // closing it for the run is not a cancel
rl.close();

process.env.DEMO_MODEL_QWEN = model;
process.env.DEMO_NUM_CTX = String(numCtx);
process.env.DEMO_THINK = think ? "1" : "0";

console.log(`\nRunning ${demo.name} on ${runnerType}...\n`);
await demo.run(runnerType);
