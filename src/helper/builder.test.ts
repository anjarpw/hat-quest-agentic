import assert from "node:assert/strict";
import { test } from "node:test";
import type { BusinessProcessTool, Schema } from "../model.js";
import { Config } from "./builder.js";

interface CashierState {
    scanned: string[];
    coffees: Array<{ brewed: boolean; packaged: boolean }>;
}

const initial: CashierState = { scanned: [], coffees: [] };
const noArgs: Schema<Record<string, never>> = { parse: () => ({}) };
const tool = (name: string): BusinessProcessTool<CashierState> => ({
    name,
    description: name,
    schema: noArgs,
    fn: async () => ({ status: "patch", value: {} }),
});
const mcpTools = [tool("heat_machine"), tool("froth_milk"), tool("scan_item")];

const full = () =>
    new Config<CashierState>(initial)
        .addTools(mcpTools)
        .addTool("brew", {
            description: "Brew a coffee",
            schema: { parse: (input) => ({ size: String((input as { size?: unknown })?.size ?? "M") }) },
            fn: async (params, prev) => ({ status: "patch", value: { coffees: [...prev.coffees, { brewed: true, packaged: params.size === "x" }] } }),
        })
        .addHat("cashier", { description: "Scans items", tools: ["scan_item"] })
        .addHat("barista", {
            description: "Brews and packages coffee",
            tools: ["heat_machine", "froth_milk", "brew"],
            contexts: [async () => "## Recipes\nlatte: espresso + milk"],
        })
        .addQuest("scanItems", { hats: ["cashier"], isDone: (s) => s.scanned.length > 0 })
        .addQuest("brewCoffee", {
            requires: ["scanItems"],
            hats: ["barista"],
            definitionOfDone: ["Every coffee in the order is brewed", "Every brewed coffee is packaged"],
            isDone: (s) => s.coffees.every((c) => c.brewed && c.packaged),
        })
        .initialHats(["cashier"]);

test("builds the config the chain describes", async () => {
    const config = full().limits({ maxSteps: 10 }).build();

    assert.equal(config.defaultSessionState, initial);
    assert.deepEqual(Object.keys(config.tools), ["heat_machine", "froth_milk", "scan_item", "brew"]);
    assert.equal(config.tools.brew!.name, "brew");
    assert.deepEqual(config.hats.cashier, { description: "Scans items", tools: ["scan_item"], contexts: [] });
    assert.equal(await config.hats.barista!.contexts[0]!(initial), "## Recipes\nlatte: espresso + milk");
    assert.deepEqual(config.quests.scanItems!.requires, []);
    assert.deepEqual(config.quests.brewCoffee!.definitionOfDone.length, 2);
    assert.equal(config.quests.brewCoffee!.validate({ scanned: [], coffees: [{ brewed: true, packaged: false }] }), false);
    assert.equal(config.quests.brewCoffee!.validate({ scanned: [], coffees: [{ brewed: true, packaged: true }] }), true);
    assert.deepEqual(config.initialHats, ["cashier"]);
    assert.deepEqual(config.limits, { maxSteps: 10 });
    assert.equal(config.guardrails, undefined);
    assert.equal(config.resumingCheck, undefined);
});

test("addTool keeps the tool's own fn and schema", async () => {
    const brew = full().build().tools.brew!;
    const params = brew.schema.parse({ size: "x" });
    assert.deepEqual(await brew.fn(params, initial), { status: "patch", value: { coffees: [{ brewed: true, packaged: true }] } });
});

test("addTools takes a record too", () => {
    const config = new Config<CashierState>(initial)
        .addTools({ a: tool("scan_item") })
        .addHat("cashier", { description: "", tools: ["scan_item"] })
        .initialHats(["cashier"])
        .build();
    assert.deepEqual(Object.keys(config.tools), ["scan_item"]);
});

test("each build returns fresh copies", () => {
    const builder = full();
    const a = builder.build();
    a.hats.barista!.tools.push("x");
    a.quests.brewCoffee!.requires.push("x");
    a.initialHats.push("x");
    const b = builder.build();
    assert.deepEqual(b.hats.barista!.tools, ["heat_machine", "froth_milk", "brew"]);
    assert.deepEqual(b.quests.brewCoffee!.requires, ["scanItems"]);
    assert.deepEqual(b.initialHats, ["cashier"]);
});

test("adding the same name twice throws at once", () => {
    assert.throws(() => full().addTool("brew", { description: "", schema: noArgs, fn: async () => ({ status: "failed" }) }), /Tool "brew" is already added/);
    assert.throws(() => full().addTools([tool("froth_milk")]), /Tool "froth_milk" is already added/);
    assert.throws(() => full().addHat("barista", { description: "" }), /Hat "barista" is already added/);
    assert.throws(() => full().addQuest("scanItems", { isDone: () => true }), /Quest "scanItems" is already added/);
});

test("build lists every unknown name", () => {
    const builder = new Config<CashierState>(initial)
        .addTools(mcpTools)
        .addHat("barista", { description: "", tools: ["brew", "froth_milk"] })
        .addQuest("brewCoffee", { requires: ["scanItems"], hats: ["cashier"], isDone: () => true })
        .initialHats(["cashier"])
        .resumingCheck("pay", async (_p, state, call) => ({ state: state as CashierState, call }));

    assert.throws(() => builder.build(), (err: Error) => {
        assert.match(err.message, /Hat "barista" refers to unknown tool "brew"/);
        assert.match(err.message, /Quest "brewCoffee" refers to unknown quest "scanItems"/);
        assert.match(err.message, /Quest "brewCoffee" refers to unknown hat "cashier"/);
        assert.match(err.message, /initialHats refers to unknown hat "cashier"/);
        assert.match(err.message, /resumingCheck refers to unknown tool "pay"/);
        assert.doesNotMatch(err.message, /froth_milk/);
        return true;
    });
});

test("build needs at least one initial hat", () => {
    const builder = new Config<CashierState>(initial).addHat("cashier", { description: "" });
    assert.throws(() => builder.build(), /initialHats is empty/);
});

test("build rejects quests that require each other in a cycle", () => {
    const builder = full()
        .addQuest("pay", { requires: ["pack"], isDone: () => true })
        .addQuest("pack", { requires: ["brewCoffee", "pay"], isDone: () => true });
    assert.throws(() => builder.build(), /cycle: pay -> pack -> pay/);
});
