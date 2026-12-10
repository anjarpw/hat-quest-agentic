// The cashier demo config, built on MartState.
//  - cashier: only scans the items of the order into the basket (quest scanAll).
//  - kitchen: investigates each basket line that needs treatment and does its open steps (quest prepareAll, the preparation tools).
// The cashier reaches the kitchen by CF_changeHat; prepareAll waits for scanAll and is checked from the basket (every coffee and food 'ready').

import { ConfigComposer, type HatComposer } from "../../helper/composer.js";
import type { Config } from "../../models/index.js";
import type { Quest } from "../../models/misc.js";
import type { Tool, ToolResult } from "../../models/tools.js";
import { CashierActivityLog, generateBasketItemId, generateChecklistInstruction, generateDefaultMartState, isChecklistCompleted, type BasketItem, type MartState } from "./mart.js";

// ---------------------------------------------------------------- tools

const itemOfSku = (state: Readonly<MartState>, sku: string) => state.availableItems.find((item) => item.sku === sku);

/** How many of the item are in the basket already, over all its lines. */
const quantityInBasket = (state: Readonly<MartState>, sku: string) =>
    state.basket.filter((line) => line.sku === sku).reduce((sum, line) => sum + line.quantity, 0);

/** The items the mart sells as a markdown table; the quantity is what is still available, i.e. the stock less what is in the basket. */
function formatAvailableItems(state: Readonly<MartState>): string {
    const rows = state.availableItems.map((item) => {
        const options = Object.entries(item.options).map(([option, choices]) => `${option}: ${choices.join("/")}`).join("; ") || "-";
        return `| ${item.sku} | ${item.name} | ${item.itemType} | ${options} | ${item.quantity - quantityInBasket(state, item.sku)} |`;
    });
    return [
        "| SKU | Name | Type | Options | Available quantity |",
        "| --- | --- | --- | --- | --- |",
        ...rows,
    ].join("\n");
}

const basketLine = (state: Readonly<MartState>, basketItemId: string) => state.basket.find((line) => line.id === basketItemId);

const BASKET_ITEM_ID = { type: "string", description: "The id of the basket line, e.g. B1, as shown in basket" };

type ScanParams = { sku: string; quantity?: number; selectedOptions?: Record<string, string> };

const scanItem: Tool<ScanParams, MartState> = {
    name: "scanItem",
    description:
        "Scan an item into the basket, with the options the customer chose for it. " +
        "Each option must be one the item offers (see its options in availableItems). " +
        "Coffee and food are scanned one at a time (quantity 1, one basket line each, since each has its own options); only ordinary items can have a quantity above 1. Please careful about the quantity" +
        "The preparation steps of the line are listed in its todoChecklists (false = still to do); the line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: {
            sku: { type: "string", description: "The SKU of the item, as in availableItems" },
            quantity: { type: "number", description: "How many to scan (default 1). Only ordinary items can be more than 1; coffee and food must be 1, scan them again for each one." },
            selectedOptions: {
                type: "object",
                description: "The options chosen, keyed by option name, e.g. { \"temperature\": \"iced\", \"milk\": \"oat\" }",
                additionalProperties: { type: "string" },
            },
        },
        required: ["sku"],
    },
    invoke: async ({ sku, quantity = 1, selectedOptions = {} }, prevState) => {
        const item = itemOfSku(prevState, sku);
        if (!item) return { status: "failed", reason: `"${sku}" is not an item the mart sells` };
        if (!Number.isInteger(quantity) || quantity < 1) return { status: "failed", reason: `quantity must be a whole number of 1 or more, got ${quantity}` };
        // Coffee and food are prepared one at a time, each with its own options and checklist: one basket line per cup or dish.
        if (item.itemType !== "ordinary" && quantity !== 1) {
            return { status: "failed", reason: `${item.name} is a ${item.itemType} item and is scanned one at a time: use quantity 1 and scan it again for each one (got ${quantity})` };
        }
        const inBasket = quantityInBasket(prevState, sku);
        if (inBasket + quantity > item.quantity) {
            return { status: "failed", reason: `Only ${item.quantity} ${item.name} in stock, and ${inBasket} already in the basket` };
        }
        for (const [option, value] of Object.entries(selectedOptions)) {
            const allowed = item.options[option];
            if (!allowed) return { status: "failed", reason: `${item.name} has no option "${option}" (it offers: ${Object.keys(item.options).join(", ") || "none"})` };
            if (!allowed.includes(value)) return { status: "failed", reason: `"${value}" is not a choice for ${option} of ${item.name} (choices: ${allowed.join(", ")})` };
        }
        return {
            status: "success:update",
            apply: (prev) => {
                const line: BasketItem = { id: generateBasketItemId(prev.basket), sku, quantity, status: "requested", selectedOptions, todoChecklists: {} };
                line.todoChecklists = generateChecklistInstruction(line);
                line.status = isChecklistCompleted(line.todoChecklists);
                return { basket: [...prev.basket, line], allItemsScanned: false };
            },
        };
    },
};


const log: CashierActivityLog = new CashierActivityLog()

type BasketItemParams = { basketItemId: string };
function addToChecklist({ basketItemId }: BasketItemParams, prevState: MartState, checklistKey: string, logFn: (l: BasketItem) => any): ToolResult<MartState> {
    const line = basketLine(prevState, basketItemId);
    if (!line) return { status: "failed", reason: `There is no basket line "${basketItemId}" (basket: ${prevState.basket.map((l) => l.id).join(", ") || "empty"})` };
    if (line.todoChecklists[checklistKey] === undefined) {
        return { status: "failed", reason: `${basketItemId} has no "${checklistKey}" step (its todoChecklists: ${Object.keys(line.todoChecklists).join(", ") || "none"})` };
    }
    if (line.todoChecklists[checklistKey]) return { status: "failed", reason: `The "${checklistKey}" step of ${basketItemId} is already done` };
    return {
        status: "success:update",
        apply: (prev: MartState) => ({
            basket: prev.basket.map((l) => {
                if (l.id !== basketItemId) return l;
                const todoChecklists = { ...l.todoChecklists, [checklistKey]: true }
                logFn(l)
                return { ...l, todoChecklists, status: isChecklistCompleted(todoChecklists) };
            }),
        }),
    };
}
const addIce: Tool<BasketItemParams, MartState> = {
    name: "addIce",
    description:
        "Add ice to a basket item that was chosen iced: it does the 'iceAdded' step of its todoChecklists. " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: { basketItemId: BASKET_ITEM_ID },
        required: ["basketItemId"],
    },
    invoke: async (params, prevState) => {
        return addToChecklist(params, prevState, "iceAdded", (l) => log.addIce(l))
    },
};


const addSyrup: Tool<BasketItemParams & {flavor: string}, MartState> = {
    name: "addSyrup",
    description:
        "Add the syrup the customer chose to a basket item: it does the 'syrupAdded:<syrup>' step of its todoChecklists (e.g. syrupAdded:vanilla). " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: {
            basketItemId: BASKET_ITEM_ID,
            flavor: { type: "string", description: "The syrup the customer chose for this line, as in its selectedOptions, e.g. vanilla" },
        },
        required: ["basketItemId", "flavor"],
    },
    invoke: async (params, prevState) => {
        const step = `syrupAdded:${params.flavor}`
        return addToChecklist(params, prevState, step, (l) => log.addSyrup(l, params.flavor));
    },
};

const addMilk: Tool<BasketItemParams & { variant: string }, MartState> = {
    name: "addMilk",
    description:
        "Add the milk the customer chose to a basket item: it does the 'milkAdded:<milk>' step of its todoChecklists (e.g. milkAdded:oat). " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: {
            basketItemId: BASKET_ITEM_ID,
            variant: { type: "string", description: "The milk the customer chose for this line, as in its selectedOptions, e.g. oat" },
        },
        required: ["basketItemId", "variant"],
    },
    invoke: async (params, prevState) => {
        return addToChecklist(params, prevState, `milkAdded:${params.variant}`, (l) => log.addMilk(l, params.variant));
    },
};

const addSugar: Tool<BasketItemParams & { level: string }, MartState> = {
    name: "addSugar",
    description:
        "Add the sugar the customer chose to a basket item: it does the 'sugarAdded:<level>' step of its todoChecklists (e.g. sugarAdded:less). " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: {
            basketItemId: BASKET_ITEM_ID,
            level: { type: "string", description: "The sugar level the customer chose for this line, as in its selectedOptions, e.g. less" },
        },
        required: ["basketItemId", "level"],
    },
    invoke: async (params, prevState) => {
        return addToChecklist(params, prevState, `sugarAdded:${params.level}`, (l) => log.addSugar(l, params.level));
    },
};

const addUtensil: Tool<BasketItemParams & { cutlery: string }, MartState> = {
    name: "addUtensil",
    description:
        "Add the cutlery the customer chose to a basket item: it does the 'utensilAdded:<cutlery>' step of its todoChecklists (e.g. utensilAdded:spoon). " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: {
            basketItemId: BASKET_ITEM_ID,
            cutlery: { type: "string", description: "The cutlery the customer chose for this line, as in its selectedOptions, e.g. spoon" },
        },
        required: ["basketItemId", "cutlery"],
    },
    invoke: async (params, prevState) => {
        return addToChecklist(params, prevState, `utensilAdded:${params.cutlery}`, (l) => log.addUtensil(l, params.cutlery));
    },
};

const reheat: Tool<BasketItemParams, MartState> = {
    name: "reheat",
    description:
        "Reheat a basket item that needs it (the beef curry rice): it does the 'reheated' step of its todoChecklists. " +
        "The line is 'ready' once every step is done.",
    paramsSchema: {
        type: "object",
        properties: { basketItemId: BASKET_ITEM_ID },
        required: ["basketItemId"],
    },
    invoke: async (params, prevState) => {
        return addToChecklist(params, prevState, "reheated", (l) => log.reheat(l));
    },
};

// Each tool has its own params type, hence `any` for the list.
export const cashierTools: Tool<any, MartState>[] = [scanItem, addIce, addSyrup, addMilk, addSugar, addUtensil, reheat];

// ---------------------------------------------------------------- config

/** JSON Schema of MartState, given to the LLM so it can read the state. */
const martStateSchema = {
    type: "object",
    description: "The FamMart counter: what the customer has asked for, and what the mart sells.",
    properties: {
        basket: {
            type: "array",
            description: "The items of the current customer's order.",
            items: {
                type: "object",
                properties: {
                    id: { type: "string", description: "Identifier of this basket line." },
                    sku: { type: "string", description: "SKU of the item, as in availableItems." },
                    quantity: { type: "number", description: "How many of this item the customer wants." },
                    status: { type: "string", enum: ["requested", "ready"], description: "'requested' until the item is prepared, then 'ready'." },
                    selectedOptions: {
                        type: "object",
                        description: "The option chosen for this item, keyed by option name (e.g. temperature: iced). Values come from the item's options.",
                        additionalProperties: { type: "string" },
                    },
                    todoChecklists: {
                        type: "object",
                        description: "The preparation steps of this item, keyed by step (e.g. iceAdded, syrupAdded:vanilla): false while still to do, true once done.",
                        additionalProperties: { type: "boolean" },
                    },
                },
            },
        },
        allItemsScanned: {
            type: "boolean",
            description: "Whether the cashier confirmed every item of the customer's order is in the basket (the 'scanAll' quest). Scanning another item clears it.",
        },
        availableItems: {
            type: "array",
            description: "What the mart sells.",
            items: {
                type: "object",
                properties: {
                    name: { type: "string", description: "Human name of the item." },
                    sku: { type: "string", description: "Identifier of the item." },
                    quantity: { type: "number", description: "How many the mart has in stock." },
                    itemType: { type: "string", enum: ["ordinary", "food", "coffee"], description: "Whether the item needs preparation: coffee and food do, ordinary does not." },
                    options: {
                        type: "object",
                        description: "The choices the customer has for this item, keyed by option name, each with its allowed values.",
                        additionalProperties: { type: "array", items: { type: "string" } },
                    },
                },
            },
        },
    },
};

// ---------------------------------------------------------------- hats

const cashier: HatComposer<MartState> = {
    name: "cashier",
    wearThisIf: "Wear this to scan the items of the customer's order into the basket.",
    
    getBaselineContext: async (state) => {
        const scanned = state.basket
            .map((line) => {
                const options = Object.entries(line.selectedOptions).map(([k, v]) => `${k}=${v}`).join(", ");
                return `${line.id}: ${line.sku} x${line.quantity}${options ? ` (${options})` : ""}`;
            })
            .join("\n  ") || "nothing yet";
        return [
            "You are the cashier. Your only job is to scan every item the customer asked for into the basket, with the options they chose (scanItem).",
            `Available items:\n${formatAvailableItems(state)}`,
            "Do not prepare anything as it's not your task! An item does not need to be ready to be in the basket.",
            "Scan each requested item exactly once: never scan again an item already in the basket. But please make sure everything that is mention is scanned",
            `In the basket so far:\n  ${scanned}`,
            state.allItemsScanned
                ? "The order is confirmed as fully scanned. Your job is done: hand over to the kitchen now by calling CF_changeHat with hat \"kitchen\" (do not answer in text)."
                : "When every item of the customer's order is in the basket, complete the 'scanAll' quest. Please don't add duplicated item.",
                
        ].join("\n");
    },
    toolNames: [scanItem.name],
    recommendedQuestNames: ["scanAll"],
};

/** The basket lines that still have a step to do, each with the steps left (the 'requested' ones with a false step). */
const linesNeedingTreatment = (state: Readonly<MartState>) =>
    state.basket
        .map((line) => ({ line, steps: Object.entries(line.todoChecklists).filter(([, done]) => !done).map(([step]) => step) }))
        .filter(({ steps }) => steps.length > 0);

const kitchen: HatComposer<MartState> = {
    name: "kitchen",
    wearThisIf: "Wear this to investigate each basket line that needs treatment (ice, syrup, milk, sugar, cutlery, reheating) and do its open steps.",
    getBaselineContext: async (state) => {
        const pending = linesNeedingTreatment(state);
        const treatment = pending.length
            ? pending
                .map(({ line, steps }) => {
                    const options = Object.entries(line.selectedOptions).map(([k, v]) => `${k}=${v}`).join(", ");
                    return `${line.id}: ${line.sku}${options ? ` (${options})` : ""}\n    steps left: ${steps.join(", ")}`;
                })
                .join("\n  ")
            : "none: every line in the basket is ready, nothing needs treatment.";
        return [
            "You are the kitchen. Investigate each basket line that needs treatment: read its steps in todoChecklists (false = still to do), then do each open step with the tool that matches it (addIce, addSyrup, addMilk, addSugar, addUtensil, reheat).",
            "Use the options of the line (selectedOptions) for the tool params, e.g. the syrup it chose for addSyrup. Do each step once: never repeat a step that is already true. Do not scan items: that is the cashier's.",
            `Lines needing treatment:\n  ${treatment}`,
        ].join("\n");
    },
    toolNames: [addIce, addSyrup, addMilk, addSugar, addUtensil, reheat].map((tool) => tool.name),
    recommendedQuestNames: ["prepareAll"],
};

// ---------------------------------------------------------------- quests

/** Only the cashier knows what the customer asked for (the state does not hold it): it marks the quest with CF_markQuestAsCompleted (setDone). */
const scanAll: Quest<MartState> = {
    name: "scanAll",
    description: "Scan every item of the customer's order into the basket",
    requiredQuestNames: [],
    suggestedhats: [], // cashier, from recommendedQuestNames
    definitionOfDone: [
        "Every item the customer asked for in their order is in the basket (scanItem), with the options they chose, regardless of whether it is ready yet",
        "Please indicate the quantity as well",
        "It is confirmed with CF_markQuestAsCompleted('scanAll'); scanning another item afterwards clears the confirmation",
    ],
    // the confirmation only counts with something in the basket
    isDone: (state) => state.allItemsScanned && state.basket.length > 0,
    setDone: (state) => ({ ...state, allItemsScanned: true }),
};

/** Whether the basket line is a coffee or a food (what the kitchen prepares); ordinary items are ready at scan. */
const isCoffeeOrFood = (state: Readonly<MartState>, line: BasketItem) => {
    const type = itemOfSku(state, line.sku)?.itemType;
    return type === "coffee" || type === "food";
};

/** Checked automatically from the basket: every coffee and food line is 'ready' (the kitchen did all its steps). */
const prepareAll: Quest<MartState> = {
    name: "prepareAll",
    description: "Prepare every coffee and food in the basket until its status is ready",
    requiredQuestNames: ["scanAll"],
    suggestedhats: [], // kitchen, from recommendedQuestNames
    definitionOfDone: [
        "Every coffee and food line in the basket has the status 'ready', that is every step of its todoChecklists is done",
    ],
    isDone: (state) => state.basket.length > 0 && state.basket.filter((line) => isCoffeeOrFood(state, line)).every((line) => line.status === "ready"),
};

const composer = new ConfigComposer<MartState>()
    .appendTools(cashierTools)
    .addHat(cashier)
    .addHat(kitchen)
    .addQuest(scanAll)
    .addQuest(prepareAll)
    .addStateSchema(martStateSchema);

export const cashierConfig: Config<MartState> = composer.build("cashier", generateDefaultMartState());
