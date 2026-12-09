// The demos there are, shared by the wizard (index.ts) and the direct entry point (run.ts).
// Each demo is loaded on demand, and takes the type of runner to run on.

import type { RunnerType } from "./createRunners.js";

export type Demo = { name: string; summary: string; run: (runnerType: RunnerType) => Promise<void> };

export const demos: Demo[] = [
    {
        name: "cashier",
        summary: "a mart cashier scans an order, then the kitchen prepares it (2 hats)",
        run: async (runnerType) => (await import("./cashier/run.js")).runCashierDemo(runnerType),
    },
    {
        name: "weather",
        summary: "collect a week of weather reports and list the equipment to bring",
        run: async (runnerType) => (await import("./weather/run.js")).runWeatherDemo(runnerType),
    },
];
