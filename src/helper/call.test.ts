import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentConfig } from "../model.js";
import { checkCallsEligibility } from "./call.js";

type S = Record<string, never>;
const payTool = {
    description: "Pay",
    schema: {
        parse: (x: any) => {
            if (typeof x?.amount !== "number") throw new Error("amount must be a number");
            return { amount: x.amount };
        },
    },
} as unknown as AgentConfig<S>["tools"][string];
const config: Pick<AgentConfig<S>, "hats" | "quests" | "tools"> = {
    hats: { cashier: { description: "", tools: ["pay"], contexts: [] }, cook: { description: "", tools: ["refund"], contexts: [] } },
    quests: { order: { description: "", requires: [], hats: [], definitionOfDone: [] } },
    tools: { pay: payTool, refund: payTool },
};

test("checkCallsEligibility parses args of active business tools and checks control flow", () => {
    const checked = checkCallsEligibility(config, ["pay"], {
        tool_calls: [
            { id: "a", name: "pay", args: { amount: 3, extra: 1 } },
            { name: "markQuestAsComplete", args: { quest: "order" } },
        ],
    });
    assert.deepEqual(checked, [
        { id: "a", name: "pay", args: { amount: 3 } },
        { id: "call_1", name: "markQuestAsComplete", args: { quest: "order" } },
    ]);
});

test("checkCallsEligibility rejects inactive, unknown and invalid calls", () => {
    const checked = checkCallsEligibility(config, ["pay"], {
        tool_calls: [
            { id: "a", name: "refund", args: { amount: 1 } },
            { id: "b", name: "fly", args: {} },
            { id: "c", name: "pay", args: { amount: "x" } },
            { id: "d", name: "retrieve", args: { keys: [] } },
        ],
    });
    assert.deepEqual(checked.map((c) => c.error), [
        "Tool refund is not available with the hats you wear",
        "Unknown tool: fly",
        "Invalid arguments: amount must be a number",
        "keys must be a non-empty list of strings",
    ]);
});

test("checkCallsEligibility requires changeHats to be called alone", () => {
    assert.equal(checkCallsEligibility(config, [], { tool_calls: [{ id: "a", name: "changeHats", args: { hats: ["cook"] } }] })[0]!.error, undefined);
    const checked = checkCallsEligibility(config, ["pay"], {
        tool_calls: [
            { id: "a", name: "changeHats", args: { hats: ["cook"] } },
            { id: "b", name: "pay", args: { amount: 1 } },
        ],
    });
    assert.equal(checked[0]!.error, "changeHats must be called alone");
    assert.equal(checked[1]!.error, undefined);
});

test("checkCallsEligibility reports malformed calls", () => {
    assert.deepEqual(checkCallsEligibility(config, [], { invalid_tool_calls: [{ id: "x", name: "pay", error: "bad json" }, {}] }), [
        { id: "x", name: "pay", args: undefined, error: "Malformed call: bad json" },
        { id: "invalid_1", name: "unknown", args: undefined, error: "Malformed call: could not parse arguments" },
    ]);
});
