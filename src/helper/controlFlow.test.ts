import assert from "node:assert/strict";
import { test } from "node:test";
import { checkControlFlow, createControlFlowSpecs } from "./controlFlow.js";

const hats = {
    cashier: { description: "Takes payments", tools: [], contexts: [] },
    cook: { description: "Makes food", tools: [], contexts: [] },
};
const quests = {
    order: { description: "Take the order", requires: [], hats: ["cashier"], definitionOfDone: ["Order is saved"] },
    serve: { description: "Serve the food", requires: ["order"], hats: ["cook"], definitionOfDone: ["Food is served"] },
};
test("createControlFlowSpecs offers all control flow tools, limited to configured names", () => {
    const specs = createControlFlowSpecs({ hats, quests });
    assert.deepEqual(specs.map((s) => s.name), ["changeHats", "markQuestAsComplete", "remember", "retrieve"]);
    const schema = (name: string) => specs.find((s) => s.name === name)!.schema as any;
    assert.deepEqual(schema("changeHats").properties.hats.items.enum, ["cashier", "cook"]);
    assert.deepEqual(schema("markQuestAsComplete").properties.quest.enum, ["order", "serve"]);
});

test("createControlFlowSpecs leaves out markQuestAsComplete when there are no quests", () => {
    const names = createControlFlowSpecs({ hats, quests: {} }).map((s) => s.name);
    assert.deepEqual(names, ["changeHats", "remember", "retrieve"]);
});

test("checkControlFlow accepts valid calls", () => {
    const config = { hats, quests };
    assert.equal(checkControlFlow(config, "changeHats", { hats: ["cook"] }), null);
    assert.equal(checkControlFlow(config, "markQuestAsComplete", { quest: "order" }), null);
    assert.equal(checkControlFlow(config, "remember", { keys: ["menu"], note: "tea" }), null);
    assert.equal(checkControlFlow(config, "retrieve", { keys: ["menu"] }), null);
});

test("checkControlFlow rejects bad arguments and unknown names", () => {
    const config = { hats, quests };
    assert.equal(checkControlFlow(config, "changeHats", { hats: [] }), "hats must be a non-empty list of hat names");
    assert.equal(checkControlFlow(config, "changeHats", { hats: ["cook", "pilot"] }), "Unknown hat(s): pilot");
    assert.equal(checkControlFlow(config, "changeHats", { hats: ["toString"] }), "Unknown hat(s): toString");
    assert.equal(checkControlFlow(config, "markQuestAsComplete", { quest: "fly" }), "Unknown quest: fly");
    assert.equal(checkControlFlow(config, "markQuestAsComplete", undefined), "Unknown quest: undefined");
    assert.equal(checkControlFlow(config, "remember", { keys: ["menu"], note: "" }), "note must be a non-empty string");
    assert.equal(checkControlFlow(config, "retrieve", { keys: [1] }), "keys must be a non-empty list of strings");
    assert.equal(checkControlFlow(config, "dance", {}), "Unknown tool: dance");
});
