// The FamMart demo config: every exposed Mart method becomes a tool, worn by three hats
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
    isUnitReady,
    itemOf,
    unitStatus,
    type ItemType,
    paymentProgress,
    pendingPreparation,
    martStateSchema,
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
const ITEM_NAME = { type: "string", description: "The item's name as shown in the item list or the basket, e.g. Caffe latte (not its SKU)" };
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
const UNIT_ITEM_NAME = {
    ...ITEM_NAME,
    description: `${ITEM_NAME.description}; may be left out when basketId is given`,
};
/**
 * A preparation step works on one unit: picked by basketId, or the next one of itemName that needs it.
 * Give basketId, itemName, or both; with only a basketId, the item is the one on that basket line.
 */
const UNIT_PARAMS = {
    type: "object",
    properties: { itemName: UNIT_ITEM_NAME, basketId: BASKET_ID },
};

type UnitParams = { itemName?: string; basketId?: string };

const scanningTools = [
    martTool<{ itemName: string; quantity?: number }>(
        "scanItem",
        "Scan an item into the basket. Each unit scanned gets its own basket id (B1, B2, ...): coffee and food units start pending and become ready after their last step, other items are ready at once. Not allowed once the total is shown.",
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
                itemName: UNIT_ITEM_NAME,
                syrupName: { type: "string", description: "The syrup the customer asked for, e.g. vanilla, caramel, hazelnut" },
                basketId: BASKET_ID,
            },
            required: ["syrupName"],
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

/** The whole basket, one unit per line with its basket id and status: what the cashier sees. */
function describeBasket(state: Readonly<MartState>): string {
    if (!state.basket.length) return "Basket right now: nothing scanned yet.";
    return ["Basket right now:", ...state.basket.map((l) => `- ${unitStatus(state, l)}`)].join("\n");
}

/** Whether the basket holds a unit of this type that is not ready yet. */
const hasUnitsToPrepare = (state: Readonly<MartState>, type: ItemType) =>
    state.basket.some((l) => itemOf(state, l.sku)?.type === type && !isUnitReady(l));

/** The hat that prepares each type of item. */
const PREPARING_HAT: Partial<Record<ItemType, string>> = { coffee: "barista", food: "cooker" };

/**
 * One line per type with pending units, other than the one left out, naming the hat that prepares it,
 * e.g. `- food [B4] is pending: switch with CF_changeHat("cooker")`.
 */
function pendingHandovers(state: Readonly<MartState>, except?: ItemType): string[] {
    const pending = state.basket.filter((l) => !isUnitReady(l));
    const lines: string[] = [];
    for (const type of new Set(pending.map((l) => itemOf(state, l.sku)?.type))) {
        const hat = type && type !== except && PREPARING_HAT[type];
        if (!hat) continue;
        const ids = pending.filter((l) => itemOf(state, l.sku)?.type === type).map((l) => l.basketId).join(", ");
        lines.push(`- ${type} [${ids}] is pending: switch with CF_changeHat("${hat}")`);
    }
    return lines;
}

/**
 * The barista's or cooker's view of the basket: only units of its type.
 * With nothing of its type left to prepare, it sends the hat to the one with pending items, or else back to the cashier.
 */
function describeBasketToPrepare(state: Readonly<MartState>, type: ItemType): string {
    const units = state.basket.filter((l) => itemOf(state, l.sku)?.type === type);
    if (units.some((l) => !isUnitReady(l))) {
        return [`${type} in the basket (basket id, item, status):`, ...units.map((l) => `- ${unitStatus(state, l)}`)].join("\n");
    }
    const done = units.length
        ? `No more ${type} to prepare: [${units.map((l) => l.basketId).join(", ")}] ready.`
        : `There is no ${type} in the basket to prepare.`;
    const handovers = pendingHandovers(state, type);
    if (handovers.length) return [`${done} Other items are still pending, change to the hat that prepares them:`, ...handovers].join("\n");
    return `${done} Nothing else is pending: go back to the cashier with CF_changeHat("cashier").`;
}

/**
 * The cashier's next move, from the basket: with every unit ready, payment;
 * with units still pending, the hat that prepares each of their types.
 */
function cashierNextStep(state: Readonly<MartState>): string {
    const p = paymentProgress(state);
    if (p.saleClosed) return "The sale is closed: every payment step is done.";
    if (p.totalShown) return paymentNextStep(p);
    if (!state.basket.length) return "Next: scan the customer's items.";
    const handovers = pendingHandovers(state);
    if (!handovers.length) return "Every item in the basket is ready: continue to payment, starting with showTotal.";
    return ["The basket has something pending: check the item type, you can act as the cooker or the barista.", ...handovers].join("\n");
}

/** Once the total is shown, the one payment step left to do next; the sale is not finished until closeSale. */
function paymentNextStep(p: ReturnType<typeof paymentProgress>): string {
    const rp = (amount: number) => `Rp ${amount.toLocaleString("en-US")}`;
    const next = (step: string) => `Payment in progress, not finished until closeSale. Next: ${step}.`;
    if (!p.paid) return next(`take the payment of ${rp(p.total)}: receiveCash(amount), payByQris or tapCard`);
    if (p.changeDue > 0 && !p.changeGiven) return next(`giveChange (${rp(p.changeDue)} is due back)`);
    if (!p.receiptPrinted) return next("printReceipt");
    if (!p.bagged) return next("bagItems");
    return next("closeSale");
}

const cashier: HatComposer<MartState> = {
    name: "cashier",
    description: "Wear this at the counter: scan the customer's items, take payment, print the receipt, bag the items and close the sale.",
    llmModelName: "qwen",
    getBaselineContext: async (state) =>
        [
            "You are the FamMart cashier.",
            ITEM_LIST,
            CUSTOMER_REQUEST,
            describeBasket(state),
            "Scan everything first, including the coffee and food the customer asked for: payment starts with showTotal, and no more scanning is allowed after it.",
            cashierNextStep(state),
            "Payment order: showTotal, then receiveCash + giveChange (if change is due) or payByQris or tapCard, then printReceipt, bagItems, closeSale.",
        ].join("\n"),
    toolNames: [...names(scanningTools), ...names(paymentTools)],
    recommendedQuestNames: ["scan", "pay"],
};

const barista: HatComposer<MartState> = {
    name: "barista",
    description: "Wear this to prepare the coffee items in the basket.",
    llmModelName: "llama",
    getBaselineContext: async (state) => {
        const basket = describeBasketToPrepare(state, "coffee");
        if (!hasUnitsToPrepare(state, "coffee")) return ["You are the FamMart barista.", basket].join("\n");
        return [
            "You are the FamMart barista.",
            CUSTOMER_REQUEST,
            basket,
            `Each cup goes through ${PREPARATION.coffee.join(" -> ")}, one call per step per cup: use the item name (e.g. Caffe latte) and pass the cup's basketId.`,
            `Optional extras (${EXTRAS.coffee.join(", ")}) can go in any time after placeCup and before sealLid, once per cup, only when the customer asked for them.`,
            "Every pending cup above must become ready. Only touch coffee items.",
        ].join("\n");
    },
    toolNames: [...names(basketCheckTools), ...names(coffeeTools)],
    recommendedQuestNames: ["prepare"],
};

const cooker: HatComposer<MartState> = {
    name: "cooker",
    description: "Wear this to prepare the food items in the basket.",
    llmModelName: "llama", // shares the barista's model
    getBaselineContext: async (state) => {
        const basket = describeBasketToPrepare(state, "food");
        if (!hasUnitsToPrepare(state, "food")) return ["You are the FamMart cook.", basket].join("\n");
        return [
            "You are the FamMart cook.",
            basket,
            `Each unit goes through ${PREPARATION.food.join(" -> ")}, one call per step per unit: use the item name (e.g. Chicken bento) and pass the unit's basketId.`,
            "Every pending food unit above must become ready. Only touch food items.",
        ].join("\n");
    },
    toolNames: [...names(basketCheckTools), ...names(foodTools)],
    recommendedQuestNames: ["prepare"],
};

// ---------------------------------------------------------------- quests

/** The sale is closed once closeSale has run (until the next scan starts a new one). */
const saleClosed = (state: Readonly<MartState>) => state.payment.saleClosed;

const scan: Quest<MartState> = {
    name: "scan",
    description: "Scan every item the customer brought or asked for into the basket",
    requiredQuestNames: [],
    suggestedHatNames: [], // cashier, from recommendedQuestNames
    definitionOfDone: [
        "Every item the customer brought or asked for is in the basket, the right number of units, including the coffee and food still to be prepared",
        "Scanned coffee then goes to the barista and scanned food to the cooker (the prepare quest)",
        "If you have completed all the scan and change to other hat, don't forget to call CF_markAsCompleted('scan')"
    ],
    // only the agent knows what the customer asked for: it marks this with CF_markQuestAsCompleted (setDone),
    // and any later scan clears the mark
    isDone: (state) => state.scanConfirmed,
    setDone: (state) => ({ ...state, scanConfirmed: true }),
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
    // every definition-of-done line is a flag on state.payment
    isDone: (state) => {
        const p = paymentProgress(state);
        return p.totalShown && p.paid && (p.changeDue <= 0 || p.changeGiven) && p.receiptPrinted && p.bagged && p.saleClosed;
    },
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

export const martConfig: Config<MartState> = { ...composer.build("cashier", initialState), stateSchema: martStateSchema };

