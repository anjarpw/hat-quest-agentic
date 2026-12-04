// Runs the FamilyMart cashier demo through LangGraph with a local Ollama model.
//
//   npm run demo                                   # the README order, paid with Rp 100,000 cash
//   npm run demo -- "Two lattes please, by QRIS"   # any other order
//
// Env: OLLAMA_MODEL (default qwen2.5-coder:3b), OLLAMA_URL (default http://localhost:11434), MAX_STEPS (default 40).

/// <reference types="node" />
import { ChatOllama } from "@langchain/ollama";
import type { BaseMessage } from "@langchain/core/messages";
import { LangraphProcess } from "../adapter/langgraph/langgraph.js";
import type { ToolCallingModel } from "../adapter/langgraph/types.js";
import { withTextToolCalls } from "./textToolCalls.js";
import { familyMartConfig } from "./config.js";
import { exampleItems, Mart, type LogEntry } from "./mart.js";

// qwen2.5-coder:3b writes its tool calls as JSON text rather than native tool calls: turn them back.
const model = withTextToolCalls(new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen2.5-coder:3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
}) as unknown as ToolCallingModel);

const mart = new Mart(exampleItems());
const config = { ...familyMartConfig(mart), limits: { maxSteps: Number(process.env.MAX_STEPS ?? 40) } };
const process_ = new LangraphProcess(config, { model, costOf: () => 0 });

const query = process.argv.slice(2).join(" ") || "Water, chips, a latte and a chicken bento please. Paying with Rp 100,000 cash.";
const render = ({ action, ...args }: LogEntry) => [action, ...Object.values(args)].join(" ");

console.log(`Customer: ${query}\n`);
const started = Date.now();
let logged = 0;
let last: any;

for await (const chunk of await process_.graph.stream({ query }, { streamMode: "values", recursionLimit: 1_000 })) {
    last = chunk;
    // Print what the model asked for, as soon as its reply lands.
    const reply = (chunk.messages as BaseMessage[] | undefined)?.at(-1) as any;
    if (reply?._printed !== true && reply?.tool_calls?.length) {
        reply._printed = true;
        for (const c of reply.tool_calls) console.log(`  model → ${c.name}(${JSON.stringify(c.args)})`);
    }
    // And what actually happened at the counter.
    for (; logged < mart.state.activityLog.length; logged++) console.log(`  mart  ✓ ${render(mart.state.activityLog[logged]!)}`);
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n--- after ${last?.steps ?? "?"} steps, ${seconds}s ---`);
console.log("Quests:   ", JSON.stringify(last?.checklist));
console.log("Halt:     ", JSON.stringify(last?.halt));
console.log("Response: ", last?.response);
console.log("Activity: ", mart.state.activityLog.map(render).join(", ") || "(none)");
console.log("Stock:    ", mart.state.items.map((i) => `${i.sku} ${i.quantity}`).join(", "));
