// Runs one demo without any question, e.g. for scripts.
//
//   tsx src/demo/run.ts <cashier|weather> [agentic-loop]
//
// The runner defaults to DEMO_RUNNER, else agentic-loop. Settings come from .env / DEMO_* as in the wizard.

import { existsSync } from "node:fs";
import { demos } from "./catalog.js";
import { resolveRunnerType, runnerTypes } from "./createRunners.js";

if (existsSync(".env")) process.loadEnvFile(".env");

const [name, requestedRunner] = process.argv.slice(2);
const demo = demos.find((d) => d.name === name);
if (!demo) {
    console.error(`Usage: tsx src/demo/run.ts <${demos.map((d) => d.name).join("|")}> [${runnerTypes.join("|")}]`);
    process.exit(1);
}

try {
    await demo.run(resolveRunnerType(requestedRunner));
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
