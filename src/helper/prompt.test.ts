import assert from "node:assert/strict";
import { test } from "node:test";
import { createSystemPrompt, type PromptState } from "./prompt.js";

const hats = {
    cashier: { description: "Takes payments", tools: [], contexts: [] },
    cook: { description: "Makes food", tools: [], contexts: [] },
};
const quests = {
    order: { description: "Take the order", requires: [], hats: ["cashier"], definitionOfDone: ["Order is saved"] },
    serve: { description: "Serve the food", requires: ["order"], hats: ["cook"], definitionOfDone: ["Food is served"] },
};
const empty: PromptState = { hats: ["cashier"], contexts: [], checklist: {}, memory: {} };

test("createSystemPrompt lists worn and other hats, quests with their state, and rules", () => {
    const prompt = createSystemPrompt({ hats, quests }, { ...empty, checklist: { order: true } });
    assert.match(prompt, /## Hats you wear\n- cashier: Takes payments/);
    assert.match(prompt, /## Other hats .*\n- cook: Makes food/);
    assert.match(prompt, /- \[x\] order\n  suggested hats: cashier\n  done when: Order is saved/);
    assert.match(prompt, /- \[ \] serve\n  requires: order/);
    assert.match(prompt, /markQuestAsComplete/);
    assert.doesNotMatch(prompt, /## Context|## Memory keys/);
});

test("createSystemPrompt shows contexts and memory keys, and skips empty sections", () => {
    const prompt = createSystemPrompt(
        { hats, quests: {} },
        { hats: ["cashier", "cook"], contexts: ["Menu: tea"], checklist: {}, memory: { menu: ["tea"], prices: ["1"] } },
    );
    assert.match(prompt, /## Context\nMenu: tea/);
    assert.match(prompt, /## Memory keys \(read with retrieve\)\nmenu, prices/);
    assert.doesNotMatch(prompt, /## Other hats|## Quests|markQuestAsComplete/);
});
