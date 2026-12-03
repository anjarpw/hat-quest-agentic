import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentConfig } from "../model.js";
import { loadTools } from "./tool.js";

type S = { user: string };
const state: S = { user: "ann" };
const greet = async (s: Readonly<S>) => `User: ${s.user}`;
const menu = async () => "Menu: soup";
const tool = {} as AgentConfig<S>["tools"][string];
const hat = (tools: string[], contexts: AgentConfig<S>["hats"][string]["contexts"]) => ({ description: "", tools, contexts });

const config: Pick<AgentConfig<S>, "hats" | "tools"> = {
    hats: { cashier: hat(["pay", "refund"], [greet]), cook: hat(["pay", "order"], [greet, menu]) },
    tools: { pay: tool, refund: tool, order: tool },
};

test("loadTools loads the tools and contexts of the worn hats, without duplicates", async () => {
    assert.deepEqual(await loadTools(config, ["cashier", "cook"], state), {
        areToolsLoadedSuccessfully: true,
        halt: null,
        tools: ["pay", "refund", "order"],
        context: ["User: ann", "Menu: soup"],
    });
});

test("loadTools loads nothing for no hats", async () => {
    assert.deepEqual(await loadTools(config, [], state), { areToolsLoadedSuccessfully: true, halt: null, tools: [], context: [] });
});

test("loadTools halts on an unknown hat", async () => {
    assert.deepEqual(await loadTools(config, ["cashier", "pilot"], state), {
        areToolsLoadedSuccessfully: false,
        halt: { step: "hat", reason: "Unknown hat(s): pilot" },
        tools: [],
        context: [],
    });
});

test("loadTools halts on a tool missing from config.tools", async () => {
    const broken = { ...config, hats: { ...config.hats, waiter: hat(["serve", "pay", "toString"], []) } };
    assert.deepEqual(await loadTools(broken, ["waiter"], state), {
        areToolsLoadedSuccessfully: false,
        halt: { step: "tool", reason: "Unknown tool(s): serve, toString" },
        tools: [],
        context: [],
    });
});

test("loadTools halts when a context loader throws", async () => {
    const failing = async () => {
        throw new Error("db down");
    };
    const broken = { ...config, hats: { cashier: hat(["pay"], [greet, failing]) } };
    assert.deepEqual(await loadTools(broken, ["cashier"], state), {
        areToolsLoadedSuccessfully: false,
        halt: { step: "tool", reason: "Context failed to load: db down" },
        tools: [],
        context: [],
    });
});
