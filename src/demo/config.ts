// The FamilyMart demo config: every exposed Mart method becomes a tool, worn by three hats
// (cashier, barista, cooker) and worked through three quests (scan, prepare, pay). See README.md.

import { ConfigComposer, type HatComposer } from "../helper/composer.js";
import type { Config } from "../models/index.js";
import type { Quest } from "../models/misc.js";
import type { Tool } from "../models/tools.js";
import {
    EXTRAS,
    Mart,
    PREPARATION,
    describeItems,
    exampleItems,
    itemOf,
    unitStatus,
    type ItemType,
    paymentProgress,
    pendingPreparation,
    type MartState,
} from "./mart.js";

// ---------------------------------------------------------------- tools

/** A Mart holding a copy of the state, so a failed call leaves prevState untouched. */
function martFrom(state: Readonly<MartState>): Mart {
    const mart = new Mart([]);
    Object.assign(mart.state, structuredClone(state));
    return mart;
}

/** Wraps one Mart method: success replaces the state with the mart's snapshot; a throw fails the call with its message. */
function martTool<P>(
    name: string,
    description: string,
    paramsSchema: object,
    call: (mart: Mart, params: P) => Promise<void>,
): Tool<P, MartState> {
    return {
        name,
        description,
        paramsSchema,
        invoke: async (params, prevState) => {
            const mart = martFrom(prevState);
            try {
                await call(mart, params);
                return { status: "success:replace", value: mart.snapshot() };
            } catch (err) {
                return { status: "failed", reason: err instanceof Error ? err.message : String(err) };
            }
        },
    };
}

const NO_PARAMS = { type: "object", properties: {} };
const ITEM_NAME = { type: "string", description: "The item's name, exactly as in the item list" };
const ITEM_PARAMS = {
    type: "object",
    properties: { itemName: ITEM_NAME },
    required: ["itemName"],
};

type ItemParams = { itemName: string };

const BASKET_ID = {
    type: "string",
    description: "The unit's basket id, e.g. B3, as shown in the basket; leave out to take the next unit that needs this step",
};
/** A preparation step works on one unit: picked by basketId, or the next one that needs it. */
const UNIT_PARAMS = {
    type: "object",
    properties: { itemName: ITEM_NAME, basketId: BASKET_ID },
    required: ["itemName"],
};

type UnitParams = { itemName: string; basketId?: string };

const scanningTools = [
    martTool<{ itemName: string; quantity?: number }>(
        "scanItem",
        "Scan an item into the basket. Each unit scanned gets its own basket id (B1, B2, ...): coffee and food units start pending until prepared, other items are ready at once. Not allowed once the total is shown.",
        {
            type: "object",
            properties: {
                itemName: ITEM_NAME,
                quantity: { type: "integer", minimum: 1, description: "How many to scan; defaults to 1" },
            },
            required: ["itemName"],
        },
        (mart, p) => mart.scanItem(p.itemName, p.quantity),
    ),
];

/** Read-only: lets the barista and cooker confirm an item was scanned before preparing it. */
const basketCheckTools = [
    martTool<ItemParams>(
        "checkItemInBasket",
        "Check that an item has been scanned into the basket and how far its preparation is. Changes nothing. Fails if the cashier has not scanned it yet.",
        ITEM_PARAMS,
        (mart, p) => mart.checkItemInBasket(p.itemName),
    ),
];

const coffeeTools = [
    martTool<UnitParams>("placeCup", "Coffee step 1 of 3, for one cup: place a cup under the machine.", UNIT_PARAMS, (mart, p) => mart.placeCup(p.itemName, p.basketId)),
    martTool<UnitParams>("brewCoffee", "Coffee step 2 of 3, for one cup: brew into a placed cup.", UNIT_PARAMS, (mart, p) => mart.brewCoffee(p.itemName, p.basketId)),
    martTool<UnitParams & { syrupName: string }>(
        "addSyrup",
        "Optional coffee extra, for one cup: add syrup to a placed cup, any time before its lid is sealed. Only when the customer asks for a flavoured coffee; at most once per cup.",
        {
            type: "object",
            properties: {
                itemName: ITEM_NAME,
                syrupName: { type: "string", description: "The syrup the customer asked for, e.g. vanilla, caramel, hazelnut" },
                basketId: BASKET_ID,
            },
            required: ["itemName", "syrupName"],
        },
        (mart, p) => mart.addSyrup(p.itemName, p.syrupName, p.basketId),
    ),
    martTool<UnitParams>("addIce", "Optional coffee extra, for one cup: add ice to a placed cup, any time before its lid is sealed. Only when the customer asks for a cold drink; at most once per cup.", UNIT_PARAMS, (mart, p) => mart.addIce(p.itemName, p.basketId)),
    martTool<UnitParams>("sealLid", "Coffee step 3 of 3, for one cup: seal the lid of a brewed cup.", UNIT_PARAMS, (mart, p) => mart.sealLid(p.itemName, p.basketId)),
];

const foodTools = [
    martTool<UnitParams>("unwrapFood", "Food step 1 of 3, for one unit: take the wrapping off.", UNIT_PARAMS, (mart, p) => mart.unwrapFood(p.itemName, p.basketId)),
    martTool<UnitParams>("reheatFood", "Food step 2 of 3, for one unit: reheat an unwrapped unit in the microwave.", UNIT_PARAMS, (mart, p) => mart.reheatFood(p.itemName, p.basketId)),
    martTool<UnitParams>("addCutlery", "Food step 3 of 3, for one unit: add cutlery to a reheated unit.", UNIT_PARAMS, (mart, p) => mart.addCutlery(p.itemName, p.basketId)),
];

const paymentTools = [
    martTool("showTotal", "Show the customer the basket's total money amount. Needs a non-empty basket with every coffee and food item ready.", NO_PARAMS, (mart) => mart.showTotal()),
    martTool<{ amount: number }>(
        "receiveCash",
        "Take the customer's cash; it must be at least the total. Give change afterwards if it was more.",
        {
            type: "object",
            properties: { amount: { type: "integer", description: "Cash handed over, in rupiah" } },
            required: ["amount"],
        },
        (mart, p) => mart.receiveCash(p.amount),
    ),
    martTool("giveChange", "Give back the change (cash received minus the total).", NO_PARAMS, (mart) => mart.giveChange()),
    martTool("payByQris", "Take the payment of the total by QRIS.", NO_PARAMS, (mart) => mart.payByQris()),
    martTool("tapCard", "Take the payment of the total by a card tap.", NO_PARAMS, (mart) => mart.tapCard()),
    martTool("printReceipt", "Print the receipt. Needs the total paid, and change given for cash.", NO_PARAMS, (mart) => mart.printReceipt()),
    martTool("bagItems", "Bag the items. Needs the receipt printed.", NO_PARAMS, (mart) => mart.bagItems()),
    martTool("closeSale", "Close the sale: takes the basket off the stock and empties it. Needs the items bagged.", NO_PARAMS, (mart) => mart.closeSale()),
];

const names = (tools: Tool<any, MartState>[]) => tools.map((t) => t.name);

// ---------------------------------------------------------------- hats

const initialState: MartState = new Mart(exampleItems(), null).snapshot();

/** What the mart sells, by name: every hat refers to items this way. */
const ITEM_LIST = `Items the mart sells (use these names in tool calls):
${describeItems(initialState)}`;

const CUSTOMER_REQUEST =
    "The customer at the counter brought a bottle of mineral water and a bag of potato chips, " +
    "and asks for a caffe latte and a chicken bento. They pay with a Rp 100,000 note.";

/** The order of work across hats, shown to every hat. */
const WORKFLOW = [
    "Workflow:",
    "1. Cashier: scan EVERY item into the basket first, both what the customer brought and what they asked for (coffee and food included), then mark the scan quest.",
    "2. Barista: prepare the scanned coffee. Cooker: prepare the scanned food. Items with nothing to prepare need no other hat.",
    "3. Cashier: once everything is prepared, show the total and take payment.",
    "An item cannot be prepared before it is scanned.",
].join("\n");

/** The basket right now, one unit per line with its basket id and status; only units of the given types when given. */
function describeBasket(state: Readonly<MartState>, types?: ItemType[]): string {
    const units = state.basket.filter((l) => !types || types.includes(itemOf(state, l.sku)?.type ?? "other"));
    const what = types ? `${types.join(" and ")} units` : "units";
    if (!units.length) return `Basket right now: no ${what} scanned yet.`;
    return [`Basket right now (${what}):`, ...units.map((l) => `- ${unitStatus(state, l)}`)].join("\n");
}

const cashier: HatComposer<MartState> = {
    name: "cashier",
    description: "Wear this at the counter: scan the customer's items, take payment, print the receipt, bag the items and close the sale.",
    llmModelName: "qwen",
    getBaselineContext: async (state) =>
        [
            "You are the FamilyMart cashier.",
            ITEM_LIST,
            CUSTOMER_REQUEST,
            WORKFLOW,
            describeBasket(state),
            "Scan everything first, including the coffee and food the customer asked for: payment starts with showTotal, and no more scanning is allowed after it.",
            "After scanning, coffee is prepared by the barista and food by the cooker: switch hats for those, then come back to take payment.",
            "Payment order: showTotal, then receiveCash + giveChange (if change is due) or payByQris or tapCard, then printReceipt, bagItems, closeSale.",
        ].join("\n"),
    toolNames: [...names(scanningTools), ...names(paymentTools)],
    recommendedQuestNames: ["scan", "pay"],
};

const barista: HatComposer<MartState> = {
    name: "barista",
    description: "Wear this to prepare the coffee items in the basket.",
    llmModelName: "llama",
    getBaselineContext: async (state) =>
        [
            "You are the FamilyMart barista.",
            ITEM_LIST,
            CUSTOMER_REQUEST,
            WORKFLOW,
            describeBasket(state, ["coffee"]),
            'Before any step, call checkItemInBasket("Caffe latte") (and the same for each coffee the customer asked for). If it fails, the coffee is not scanned yet: switch to the cashier to scan it.',
            "Only prepare coffee that is already in the basket. Each cup has its own basket id (B1, B2, ...) and a status: pending, then preparing, then prepared.",
            `Each cup goes through ${PREPARATION.coffee.join(" -> ")}, one call per step per cup; pass its basketId to say which cup.`,
            `Optional extras (${EXTRAS.coffee.join(", ")}) can go in any time after placeCup and before sealLid, once per cup, only when the customer asked for them.`,
            "Every pending or preparing coffee unit must reach prepared. Only touch coffee items; hand back to the cashier when every cup is prepared.",
        ].join("\n"),
    toolNames: [...names(basketCheckTools), ...names(coffeeTools)],
    recommendedQuestNames: ["prepare"],
};

const cooker: HatComposer<MartState> = {
    name: "cooker",
    description: "Wear this to prepare the food items in the basket.",
    llmModelName: "llama", // shares the barista's model
    getBaselineContext: async (state) =>
        [
            "You are the FamilyMart cook.",
            ITEM_LIST,
            CUSTOMER_REQUEST,
            WORKFLOW,
            describeBasket(state, ["food"]),
            'Before any step, call checkItemInBasket("Chicken bento") (and the same for each food the customer asked for). If it fails, the food is not scanned yet: switch to the cashier to scan it.',
            "Only prepare food that is already in the basket. Each unit has its own basket id (B1, B2, ...) and a status: pending, then preparing, then prepared.",
            `Each unit goes through ${PREPARATION.food.join(" -> ")}, one call per step per unit; pass its basketId to say which unit.`,
            "Every pending or preparing food unit must reach prepared. Only touch food items; hand back to the cashier when every unit is prepared.",
        ].join("\n"),
    toolNames: [...names(basketCheckTools), ...names(foodTools)],
    recommendedQuestNames: ["prepare"],
};

// ---------------------------------------------------------------- quests

/** The sale is closed when the last thing logged is closeSale. */
const saleClosed = (state: Readonly<MartState>) => state.activityLog.at(-1)?.action === "closeSale";

const scan: Quest<MartState> = {
    name: "scan",
    description: "Scan every item the customer brought or asked for into the basket",
    requiredQuestNames: [],
    suggestedHatNames: [], // cashier, from recommendedQuestNames
    definitionOfDone: [
        "Every item the customer brought or asked for is in the basket, the right number of units, including the coffee and food still to be prepared",
        "Scanned coffee then goes to the barista and scanned food to the cooker (the prepare quest)",
    ],
    // no isDone: only the agent knows what the customer asked for, so it marks this itself
};

const prepare: Quest<MartState> = {
    name: "prepare",
    description: "Take every scanned coffee (barista) and food unit (cooker) in the basket through its preparation steps",
    requiredQuestNames: ["scan"],
    suggestedHatNames: [], // barista and cooker, from recommendedQuestNames
    definitionOfDone: [
        `Every coffee cup has been through ${PREPARATION.coffee.join(", ")}`,
        `Every food unit has been through ${PREPARATION.food.join(", ")}`,
    ],
    isDone: (state) =>
        saleClosed(state) ||
        paymentProgress(state).totalShown ||
        (state.basket.length > 0 && pendingPreparation(state).length === 0),
};

const pay: Quest<MartState> = {
    name: "pay",
    description: "Show the total, take the payment, print the receipt, bag the items and close the sale",
    requiredQuestNames: ["scan", "prepare"],
    suggestedHatNames: [], // cashier, from recommendedQuestNames
    definitionOfDone: [
        "The total was shown and paid (by cash with change given if due, QRIS or card)",
        "The receipt was printed and the items bagged",
        "The sale is closed",
    ],
    isDone: saleClosed,
};

// ---------------------------------------------------------------- config

const composer = new ConfigComposer<MartState>()
    .appendTools(scanningTools)
    .appendTools(basketCheckTools)
    .appendTools(coffeeTools)
    .appendTools(foodTools)
    .appendTools(paymentTools)
    .addHat(cashier)
    .addHat(barista)
    .addHat(cooker)
    .addQuest(scan)
    .addQuest(prepare)
    .addQuest(pay);

export const martConfig: Config<MartState> = composer.build("cashier", initialState);

