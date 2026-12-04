// The FamilyMart cashier as an agent config: each Mart method becomes a tool of the same name,
// worn by the `cashier` hat and worked through as three quests (scan, prepare, pay). See README.md.

import { Config } from "../helper/builder.js";
import type { AgentConfig, BusinessProcessTool, Schema } from "../model.js";
import { basketTotal, currentSale, exampleItems, Mart, paymentProgress, pendingPreparation, type MartState } from "./mart.js";

// ---- Argument schemas (hand-written: the call fails with the thrown message on bad args) ----

const asObject = (input: unknown): Record<string, unknown> =>
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};

const requireSku = (args: Record<string, unknown>): string => {
    if (typeof args.sku !== "string" || !args.sku) throw new Error("sku must be a non-empty string");
    return args.sku;
};

const requireWholeNumber = (value: unknown, name: string): number => {
    if (typeof value !== "number" || !Number.isInteger(value)) throw new Error(`${name} must be a whole number`);
    return value;
};

const noArgs: Schema<Record<string, never>> = { parse: () => ({}) };
const noArgsJson = { type: "object", properties: {} };

const skuArgs: Schema<{ sku: string }> = { parse: (input) => ({ sku: requireSku(asObject(input)) }) };
const skuJson = {
    type: "object",
    properties: { sku: { type: "string", description: "The item's SKU, e.g. CF-LATTE" } },
    required: ["sku"],
};

const scanArgs: Schema<{ sku: string; quantity?: number }> = {
    parse: (input) => {
        const args = asObject(input);
        const sku = requireSku(args);
        return args.quantity === undefined ? { sku } : { sku, quantity: requireWholeNumber(args.quantity, "quantity") };
    },
};
const scanJson = {
    type: "object",
    properties: {
        sku: skuJson.properties.sku,
        quantity: { type: "integer", minimum: 1, description: "How many to scan at once; default 1" },
    },
    required: ["sku"],
};

const cashArgs: Schema<{ amount: number }> = {
    parse: (input) => ({ amount: requireWholeNumber(asObject(input).amount, "amount") }),
};
const cashJson = {
    type: "object",
    properties: { amount: { type: "integer", description: "Cash the customer handed over, in rupiah" } },
    required: ["amount"],
};

// ---- Tools ----

/**
 * Wraps a Mart method as a tool. The mart is the one source of truth: the method changes it (or throws,
 * which fails the call with its message), and the tool hands the whole state back as a snapshot.
 * Method bodies change the state before their first await, so even parallel calls each snapshot every
 * change made so far, and the last one merged is complete.
 */
function martTool<P>(
    mart: Mart,
    name: string,
    description: string,
    schema: Schema<P>,
    jsonSchema: Record<string, unknown>,
    run: (params: P) => Promise<void>,
): BusinessProcessTool<MartState, P> {
    return {
        name,
        description,
        schema,
        jsonSchema,
        risk: "low",
        fn: async (params) => {
            await run(params);
            return { status: "replace", value: mart.snapshot() };
        },
    };
}

export function martTools(mart: Mart): Record<string, BusinessProcessTool<MartState>> {
    const tools: BusinessProcessTool<MartState, any>[] = [
        martTool(mart, "scanItem", "Scan an item into the basket. Scanning the same SKU again raises its quantity. Not allowed once the total is shown.",
            scanArgs, scanJson, (p) => mart.scanItem(p.sku, p.quantity)),

        martTool(mart, "placeCup", "Coffee step 1 of 3, one cup per call: place a cup under the machine.", skuArgs, skuJson, (p) => mart.placeCup(p.sku)),
        martTool(mart, "brewCoffee", "Coffee step 2 of 3, one cup per call: brew into a placed cup.", skuArgs, skuJson, (p) => mart.brewCoffee(p.sku)),
        martTool(mart, "sealLid", "Coffee step 3 of 3, one cup per call: seal the lid on a brewed cup.", skuArgs, skuJson, (p) => mart.sealLid(p.sku)),

        martTool(mart, "unwrapFood", "Food step 1 of 3, one unit per call: take the wrapping off.", skuArgs, skuJson, (p) => mart.unwrapFood(p.sku)),
        martTool(mart, "reheatFood", "Food step 2 of 3, one unit per call: reheat an unwrapped unit in the microwave.", skuArgs, skuJson, (p) => mart.reheatFood(p.sku)),
        martTool(mart, "addCutlery", "Food step 3 of 3, one unit per call: add cutlery to a reheated unit.", skuArgs, skuJson, (p) => mart.addCutlery(p.sku)),

        martTool(mart, "showTotal", "Tell the customer the basket's total. Needs every coffee and food item ready; ends scanning.", noArgs, noArgsJson, () => mart.showTotal()),
        martTool(mart, "receiveCash", "Take cash from the customer: at least the total. Give change next if it was more.", cashArgs, cashJson, (p) => mart.receiveCash(p.amount)),
        martTool(mart, "giveChange", "Give back the change: cash received minus the total.", noArgs, noArgsJson, () => mart.giveChange()),
        martTool(mart, "payByQris", "The customer pays the total by QRIS.", noArgs, noArgsJson, () => mart.payByQris()),
        martTool(mart, "tapCard", "The customer pays the total by tapping a card.", noArgs, noArgsJson, () => mart.tapCard()),
        martTool(mart, "printReceipt", "Print the receipt, once the total is paid (and change given, for cash).", noArgs, noArgsJson, () => mart.printReceipt()),
        martTool(mart, "bagItems", "Bag the items, once the receipt is printed.", noArgs, noArgsJson, () => mart.bagItems()),
        martTool(mart, "closeSale", "Close the sale, once the items are bagged: takes the basket off the stock and empties it.", noArgs, noArgsJson, () => mart.closeSale()),
    ];
    return Object.fromEntries(tools.map((t) => [t.name, t]));
}

// ---- Context the cashier sees every turn ----

const rupiah = (n: number) => `Rp ${n.toLocaleString("en-US")}`;

export async function counterContext(state: Readonly<MartState>): Promise<string> {
    const stock = state.items.map((i) => `- ${i.sku} (${i.type}) ${rupiah(i.price)}, ${i.quantity} in stock`).join("\n");
    const basket = state.basket.length
        ? state.basket.map((l) => `- ${l.sku} × ${l.quantity}`).join("\n") + `\nTotal: ${rupiah(basketTotal(state))}`
        : "(empty)";
    const sale = currentSale(state);
    const log = sale.length
        ? sale.map(({ action, ...args }) => `- ${action} ${Object.values(args).join(" ")}`.trimEnd()).join("\n")
        : "(nothing yet)";
    const pending = pendingPreparation(state);
    const p = paymentProgress(state);

    return [
        "## Items the mart sells", stock,
        "## Basket", basket,
        "## This sale so far", log,
        "## Still to do",
        pending.length ? `Prepare: ${pending.join(", ")}` : "Preparation: done",
        p.totalShown ? `Payment: total ${rupiah(p.total)}, ${p.paid ? "paid" : "not paid yet"}` : "Payment: total not shown yet",
    ].join("\n");
}

// ---- The config ----

const saleClosed = (state: Readonly<MartState>) => state.activityLog.at(-1)?.action === "closeSale";

/** A cashier agent over one mart; pass your own to inspect it afterwards. */
export function familyMartConfig(mart = new Mart(exampleItems())): AgentConfig<MartState> {
    const tools = martTools(mart);
    return new Config<MartState>(mart.snapshot())
        .addTools(tools)
        .addHat("cashier", {
            description:
                "A FamilyMart cashier. Scans what the customer brings, prepares coffee and food one unit at a time, " +
                "then takes payment, prints the receipt, bags the items and closes the sale.",
            tools: Object.keys(tools),
            contexts: [counterContext],
        })
        .addQuest("scan", {
            hats: ["cashier"],
            definitionOfDone: ["Every item the customer asked for is in the basket, with the right quantity."],
            isDone: (s) => s.basket.length > 0 || saleClosed(s),
        })
        .addQuest("prepare", {
            requires: ["scan"],
            hats: ["cashier"],
            definitionOfDone: ["Every coffee and food unit in the basket has been through all three of its steps."],
            isDone: (s) => (s.basket.length > 0 && pendingPreparation(s).length === 0) || saleClosed(s),
        })
        .addQuest("pay", {
            requires: ["prepare"],
            hats: ["cashier"],
            definitionOfDone: ["The total was shown and paid, the receipt printed, the items bagged and the sale closed."],
            isDone: saleClosed,
        })
        .initialHats(["cashier"])
        .build();
}
