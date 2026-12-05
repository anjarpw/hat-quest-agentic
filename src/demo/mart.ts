// The FamMart cashier demo: one stateful class, see README.md.
// Every method is async, checks that it is allowed, updates the state, and throws (changing nothing)
// when it is not allowed. There is no history: the state holds only where things stand now
// (each unit's steps done, and the payment of the sale in progress).
// Callers name items by their human name (case-insensitive); the SKU stays an internal key.
// Each scanned unit is its own basket line with a basket id (B1, B2, ...) and a status.

export type ItemType = "coffee" | "food" | "other";

export interface Item {
    /** Internal key: never shown to the agent. */
    sku: string;
    /** The human name the agent and the customer use, e.g. "Caffè latte". */
    name: string;
    /** How many the mart has in stock. */
    quantity: number;
    /** Price of one, in rupiah. */
    price: number;
    type: ItemType;
}

/**
 * Where one basket unit stands. Coffee and food start "pending" and become "ready" after their last step;
 * anything else is "ready" as soon as it is scanned. The steps done so far are in the line's stepsDone.
 */
export type BasketStatus = "pending" | "ready";

/** One scanned unit: scanning 2 lattes adds two lines. */
export interface BasketLine {
    /** Names this unit within the sale, e.g. "B3"; numbering restarts after closeSale. */
    basketId: string;
    sku: string;
    status: BasketStatus;
    /** Free text on where the unit's preparation stands, e.g. "coffee brewed into the cup"; coffee and food only. */
    currentPreparationStep?: string;
    /** The preparation steps and extras done on this unit, in order; empty for items with nothing to prepare. */
    stepsDone: Action[];
}

/** What one successful call did: only told to the narrator, never kept in the state. */
export type LogEntry =
    | { action: "scanItem"; sku: string; quantity: number; basketIds: string[] }
    | { action: "placeCup" | "brewCoffee" | "addIce" | "sealLid"; sku: string; basketId: string }
    | { action: "addSyrup"; sku: string; basketId: string; syrupName: string }
    | { action: "unwrapFood" | "reheatFood" | "addCutlery"; sku: string; basketId: string }
    | { action: "showTotal"; total: number }
    | { action: "receiveCash"; amount: number }
    | { action: "giveChange"; change: number }
    | { action: "payByQris" | "tapCard"; amount: number }
    | { action: "printReceipt" | "bagItems" | "closeSale" };

export type Action = LogEntry["action"];

/** How far the payment of the sale in progress has got: one flag per step, plus the amounts. */
export interface Payment {
    totalShown: boolean;
    paid: boolean;
    /** Whether the change was handed back; stays false when none is due. */
    changeGiven: boolean;
    receiptPrinted: boolean;
    bagged: boolean;
    /** Set by closeSale, keeping the other flags; the next scan starts a new sale. */
    saleClosed: boolean;
    /** The amount due, in rupiah, once the total is shown. */
    total?: number;
    paidBy?: "cash" | "qris" | "card";
    /** The cash received, in rupiah; cash payments only. */
    cashReceived?: number;
    /** The change handed back, in rupiah. */
    change?: number;
}

const newPayment = (): Payment => ({
    totalShown: false,
    paid: false,
    changeGiven: false,
    receiptPrinted: false,
    bagged: false,
    saleClosed: false,
});

/** The plain object the mart keeps. */
export interface MartState {
    items: Item[];
    basket: BasketLine[];
    payment: Payment;
    /** Set when the agent marks the scan quest as completed; cleared by the next scan. */
    scanConfirmed: boolean;
}

/** JSON Schema of MartState, given to the LLM so it can read the state; keep it in step with the types above. */
export const martStateSchema = {
    type: "object",
    description: "The mart: its stock, and the basket and payment of the sale in progress.",
    properties: {
        items: {
            type: "array",
            description: "The stock of the mart.",
            items: {
                type: "object",
                properties: {
                    sku: { type: "string", description: "Internal key; refer to items by name." },
                    name: { type: "string", description: "The name the customer and the tools use, e.g. \"Caffè latte\"." },
                    quantity: { type: "number", description: "How many are in stock." },
                    price: { type: "number", description: "Price of one, in rupiah." },
                    type: { enum: ["coffee", "food", "other"], description: "Coffee and food need preparation; other items do not." },
                },
            },
        },
        basket: {
            type: "array",
            description: "The units scanned in this sale, one line per unit: scanning 2 lattes adds two lines.",
            items: {
                type: "object",
                properties: {
                    basketId: { type: "string", description: "Names this unit within the sale, e.g. \"B3\"." },
                    sku: { type: "string", description: "The item this unit is (see items)." },
                    status: {
                        enum: ["pending", "ready"],
                        description: "pending: coffee or food still being prepared. ready: prepared, or an other item, which is ready once scanned.",
                    },
                    currentPreparationStep: {
                        type: "string",
                        description: "Where the preparation stands, e.g. \"coffee brewed into the cup\"; coffee and food only. Set by the preparation and extra tools themselves: there is no tool to change it directly.",
                    },
                    stepsDone: {
                        type: "array",
                        items: { type: "string" },
                        description: "The preparation steps and extras done on this unit, in order; empty for items with nothing to prepare.",
                    },
                },
            },
        },
        payment: {
            type: "object",
            description: "How far the payment of the sale in progress has got: one flag per step, plus the amounts.",
            properties: {
                totalShown: { type: "boolean", description: "Whether the total has been shown." },
                paid: { type: "boolean", description: "Whether the total has been paid (cash, QRIS or card)." },
                changeGiven: { type: "boolean", description: "Whether the change was handed back; stays false when none is due." },
                receiptPrinted: { type: "boolean", description: "Whether the receipt has been printed." },
                bagged: { type: "boolean", description: "Whether the items have been bagged." },
                saleClosed: { type: "boolean", description: "Whether the sale has been closed; the next scan starts a new sale." },
                total: { type: "number", description: "The amount due, in rupiah; set once the total has been shown." },
                paidBy: { enum: ["cash", "qris", "card"], description: "How the total was paid; absent until it is." },
                cashReceived: { type: "number", description: "The cash received, in rupiah; cash payments only." },
                change: { type: "number", description: "The change handed back, in rupiah." },
            },
        },
        scanConfirmed: {
            type: "boolean",
            description: "Whether the scan quest was marked as completed (every item the customer brought or asked for is scanned); cleared by any later scan.",
        },
    },
} as const;

/** Preparation steps for one unit, in order, by item type. */
export const PREPARATION: Record<ItemType, readonly Action[]> = {
    coffee: ["placeCup", "brewCoffee", "sealLid"],
    food: ["unwrapFood", "reheatFood", "addCutlery"],
    other: [],
};

/** Optional extras, by item type: each at most once per unit, any time after its first preparation step and before its last. */
export const EXTRAS: Record<ItemType, readonly Action[]> = {
    coffee: ["addSyrup", "addIce"],
    food: [],
    other: [],
};

/** What each preparation step or extra leaves the unit as, for `currentPreparationStep`. */
const STEP_TEXT: Partial<Record<Action, string>> = {
    placeCup: "cup placed under the machine",
    brewCoffee: "coffee brewed into the cup",
    addIce: "ice added to the cup",
    sealLid: "lid sealed, ready to hand over",
    unwrapFood: "wrapping taken off",
    reheatFood: "reheated in the microwave",
    addCutlery: "cutlery added, ready to hand over",
};

/** The free text for a step just done on a unit, e.g. "caramel syrup added to the cup". */
const preparationStepText = (action: Action, details: { syrupName?: string }): string =>
    action === "addSyrup" ? `${details.syrupName ?? "syrup"} syrup added to the cup` : STEP_TEXT[action] ?? `${action} done`;

// ---- Reading the state (pure, so quests and contexts can use them too) ----

/** The actions done on one basket unit in the current sale, in order. */
export const stepsDone = (state: Readonly<MartState>, basketId: string): Action[] =>
    state.basket.find((l) => l.basketId === basketId)?.stepsDone ?? [];

export const itemOf = (state: Readonly<MartState>, sku: string): Item | undefined =>
    state.items.find((i) => i.sku === sku);

/** The item with this human name, ignoring case and surrounding spaces. */
export const itemNamed = (state: Readonly<MartState>, name: string): Item | undefined => {
    const wanted = name.trim().toLowerCase();
    return state.items.find((i) => i.name.toLowerCase() === wanted);
};

/** What the agent may know about one item: no SKU. */
export interface ItemListing {
    name: string;
    type: ItemType;
    /** Price of one, in rupiah. */
    price: number;
    inStock: number;
}

/** The items the mart sells, by human name. */
export const listItems = (state: Readonly<MartState>): ItemListing[] =>
    state.items.map(({ name, type, price, quantity }) => ({ name, type, price, inStock: quantity }));

/** What happens to an item of this type after it is scanned, for a prompt. */
export const preparationNote = (type: ItemType): string =>
    PREPARATION[type].length
        ? `once scanned, each one needs ${PREPARATION[type].join(" -> ")}`
        : "scan only, nothing to prepare";

/** The item list as text, one line per item, for a prompt. */
export const describeItems = (state: Readonly<MartState>): string =>
    listItems(state)
        .map((i) => `- ${i.name} (${i.type}): Rp ${i.price.toLocaleString("en-US")}, ${i.inStock} in stock; ${preparationNote(i.type)}`)
        .join("\n");

/** What the agent may know about one basket unit: no SKU. */
export interface BasketListing {
    basketId: string;
    name: string;
    type: ItemType;
    /** Price of the unit, in rupiah. */
    price: number;
    status: BasketStatus;
    currentPreparationStep?: string;
}

/** The units scanned into the basket, by human name, in scanning order. */
export const scannedItems = (state: Readonly<MartState>): BasketListing[] =>
    state.basket.map(({ basketId, sku, status, currentPreparationStep }) => {
        const item = itemOf(state, sku);
        return {
            basketId, name: item?.name ?? "unknown item", type: item?.type ?? "other", price: item?.price ?? 0, status,
            ...(currentPreparationStep && { currentPreparationStep }),
        };
    });

/** How many units of the SKU are in the basket. */
export const basketQuantity = (state: Readonly<MartState>, sku: string): number =>
    state.basket.filter((l) => l.sku === sku).length;

/** The basket's total: every unit's price, added up. */
export const basketTotal = (state: Readonly<MartState>): number =>
    state.basket.reduce((sum, l) => sum + (itemOf(state, l.sku)?.price ?? 0), 0);

/** A unit can be paid for once it is "ready": nothing to prepare, or every step done. */
export const isUnitReady = (line: Readonly<BasketLine>): boolean => line.status === "ready";

/** The first preparation step this unit still needs; undefined when it needs none. */
export function nextStep(state: Readonly<MartState>, line: Readonly<BasketLine>): Action | undefined {
    const done = stepsDone(state, line.basketId);
    return PREPARATION[itemOf(state, line.sku)?.type ?? "other"].find((step) => !done.includes(step));
}

/** One unit as text, e.g. "B3 Caffe latte: pending (coffee brewed into the cup), next step sealLid". */
export function unitStatus(state: Readonly<MartState>, line: Readonly<BasketLine>): string {
    const next = nextStep(state, line);
    const step = line.currentPreparationStep ? ` (${line.currentPreparationStep})` : "";
    return `${line.basketId} ${itemOf(state, line.sku)?.name ?? line.sku}: ${line.status}${step}${next ? `, next step ${next}` : ""}`;
}

/** Every basket unit of the SKU with its status, e.g. "B2 Caffe latte: ready; B3 Caffe latte: pending, next step placeCup". */
export const preparationStatus = (state: Readonly<MartState>, sku: string): string =>
    state.basket.filter((l) => l.sku === sku).map((l) => unitStatus(state, l)).join("; ");

/** The basket units that still need preparing, e.g. "B3 Caffe latte". */
export const pendingPreparation = (state: Readonly<MartState>): string[] =>
    state.basket.filter((l) => !isUnitReady(l)).map((l) => `${l.basketId} ${itemOf(state, l.sku)?.name ?? l.sku}`);

/** How far the current sale's payment has got. */
export function paymentProgress(state: Readonly<MartState>) {
    const { total, cashReceived: cash } = state.payment;
    return {
        ...state.payment,
        total: total ?? 0,
        cash,
        changeDue: cash !== undefined && total !== undefined ? cash - total : 0,
    };
}

const rupiah = (amount: number): string => `Rp ${amount.toLocaleString("en-US")}`;

/** One log entry as a plain sentence, naming items by their human name. */
export function narrate(state: Readonly<MartState>, entry: LogEntry): string {
    const name = (sku: string) => itemOf(state, sku)?.name ?? sku;
    /** "the Caffe latte B3" */
    const unit = (e: { sku: string; basketId: string }) => `the ${name(e.sku)} ${e.basketId}`;
    switch (entry.action) {
        case "scanItem": return `Scanned ${entry.quantity} × ${name(entry.sku)} into the basket as ${entry.basketIds.join(", ")}.`;
        case "placeCup": return `Placed a cup under the machine for ${unit(entry)}.`;
        case "brewCoffee": return `Brewed ${unit(entry)} into its cup.`;
        case "addSyrup": return `Added ${entry.syrupName} syrup to ${unit(entry)}.`;
        case "addIce": return `Added ice to ${unit(entry)}.`;
        case "sealLid": return `Sealed the lid on ${unit(entry)}.`;
        case "unwrapFood": return `Unwrapped ${unit(entry)}.`;
        case "reheatFood": return `Reheated ${unit(entry)} in the microwave.`;
        case "addCutlery": return `Added cutlery to ${unit(entry)}.`;
        case "showTotal": return `Showed the customer the total: ${rupiah(entry.total)}.`;
        case "receiveCash": return `Received ${rupiah(entry.amount)} in cash.`;
        case "giveChange": return `Gave ${rupiah(entry.change)} back in change.`;
        case "payByQris": return `Took ${rupiah(entry.amount)} by QRIS.`;
        case "tapCard": return `Took ${rupiah(entry.amount)} by card tap.`;
        case "printReceipt": return "Printed the receipt.";
        case "bagItems": return "Bagged the items.";
        case "closeSale": return "Closed the sale.";
    }
}

// ---- The class ----

/** Receives one sentence per successful method call; null keeps the mart quiet. */
export type Narrator = ((sentence: string) => void) | null;

export const printNarrator: Narrator = (sentence) => console.log(`  🤖  "${sentence}"`);

export class Mart {
    readonly state: MartState;

    constructor(items: Item[], private readonly narrator: Narrator = printNarrator) {
        this.state = { items: items.map((i) => ({ ...i })), basket: [], payment: newPayment(), scanConfirmed: false };
    }

    /** A deep copy of the state, safe to hand out. */
    snapshot(): MartState {
        return structuredClone(this.state);
    }

    /** Tells the narrator what happened, in words; nothing is kept. */
    private log(entry: LogEntry): void {
        this.narrator?.(narrate(this.state, entry));
    }

    /** The item with this name; throws, listing what is sold, when there is none. */
    private itemNamed(name: string): Item {
        const item = itemNamed(this.state, name);
        if (!item) throw new Error(`No item called "${name}"; the mart sells: ${this.state.items.map((i) => i.name).join(", ")}`);
        return item;
    }

    /** The item on the basket line with this id; throws when no id is given or no line has it. */
    private itemOnBasketLine(action: Action, basketId: string | undefined): Item {
        const wanted = basketId?.trim().toUpperCase();
        if (!wanted) throw new Error(`${action} needs an itemName or a basketId`);
        const line = this.state.basket.find((l) => l.basketId.toUpperCase() === wanted);
        const ids = this.state.basket.map((l) => l.basketId).join(", ") || "none, the basket is empty";
        if (!line) throw new Error(`No basket id ${basketId?.trim()}; the basket ids are ${ids}`);
        const item = itemOf(this.state, line.sku);
        if (!item) throw new Error(`${line.basketId} holds an unknown item (${line.sku})`);
        return item;
    }

    /** The items the mart sells, without SKUs. */
    listItems(): ItemListing[] {
        return listItems(this.state);
    }

    /** The units scanned into the basket so far, each with its basket id and status. Changes nothing and logs nothing. */
    async showScannedItemsInBasket(): Promise<BasketListing[]> {
        const lines = scannedItems(this.state);
        this.narrator?.(
            lines.length === 0
                ? "The basket is empty."
                : `The basket holds ${lines.map((l) => `${l.basketId} ${l.name} (${l.status})`).join(", ")}: ${rupiah(basketTotal(this.state))} in all.`,
        );
        return lines;
    }

    /** Checks that the item has been scanned into the basket and says how far its preparation is. Changes nothing and logs nothing. */
    async checkItemInBasket(itemName: string): Promise<void> {
        const item = this.itemNamed(itemName);
        if (!basketQuantity(this.state, item.sku)) {
            throw new Error(`${item.name} is not in the basket yet: the cashier must scan it first`);
        }
        this.narrator?.(`Checked the basket: ${preparationStatus(this.state, item.sku)}.`);
    }

    // Scanning

    async scanItem(itemName: string, quantity = 1): Promise<void> {
        const item = this.itemNamed(itemName);
        const sku = item.sku;
        if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`Quantity must be a whole number of at least 1, got ${quantity}`);
        if (this.state.payment.saleClosed) this.state.payment = newPayment();
        if (paymentProgress(this.state).totalShown) throw new Error("Payment has started: no more scanning for this sale");
        const inBasket = basketQuantity(this.state, sku);
        if (inBasket + quantity > item.quantity) {
            throw new Error(`Only ${item.quantity} ${item.name} in stock; the basket already has ${inBasket}`);
        }

        // one line per unit, numbered on from the basket: B1, B2, ...
        const basketIds = Array.from({ length: quantity }, (_, i) => `B${this.state.basket.length + i + 1}`);
        const isPrepared = item.type !== "other";
        const status: BasketStatus = isPrepared ? "pending" : "ready";
        for (const basketId of basketIds) {
            this.state.basket.push({ basketId, sku, status, stepsDone: [], ...(isPrepared && { currentPreparationStep: "not started yet" }) });
        }
        this.state.scanConfirmed = false; // the basket changed: the scan quest must be marked again
        this.log({ action: "scanItem", sku, quantity, basketIds });
    }

    // Preparation: one unit per call; without a basket id, the next unit that needs the step

    async placeCup(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("coffee", "placeCup", itemName, basketId); }
    async brewCoffee(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("coffee", "brewCoffee", itemName, basketId); }
    async addSyrup(itemName: string | undefined, syrupName: string, basketId?: string): Promise<void> {
        if (!syrupName.trim()) throw new Error("addSyrup needs a syrup name");
        this.prepare("coffee", "addSyrup", itemName, basketId, { syrupName });
    }
    async addIce(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("coffee", "addIce", itemName, basketId); }
    async sealLid(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("coffee", "sealLid", itemName, basketId); }

    async unwrapFood(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("food", "unwrapFood", itemName, basketId); }
    async reheatFood(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("food", "reheatFood", itemName, basketId); }
    async addCutlery(itemName: string | undefined, basketId?: string): Promise<void> { this.prepare("food", "addCutlery", itemName, basketId); }

    /**
     * A step is allowed on a unit when it is the unit's next step; the last step makes it "ready".
     * An extra is allowed on a pending unit once its first step is done, at most once per unit, and leaves its status alone.
     * Without a basket id, a unit already started that can take the step goes before one not started yet.
     * Without an item name, the item is the one on the basket id's line.
     */
    private prepare(type: "coffee" | "food", action: Action, itemName: string | undefined, basketId: string | undefined, details: { syrupName?: string } = {}): void {
        console.log("PREPARE is called", type, action, itemName, basketId, details)
        const item = itemName?.trim() ? this.itemNamed(itemName) : this.itemOnBasketLine(action, basketId);
        const { sku, name } = item;
        if (item.type !== type) throw new Error(`${action} is for ${type} items; ${name} is ${item.type}`);
        const units = this.state.basket.filter((l) => l.sku === sku);
        if (!units.length) throw new Error(`${name} is not in the basket yet: the cashier must scan it first`);

        const steps = PREPARATION[type];
        const isExtra = EXTRAS[type].includes(action);
        /** Why this unit cannot take the action now; null when it can. */
        const isStarted = (line: BasketLine): boolean => stepsDone(this.state, line.basketId).length > 0;
        const whyNot = (line: BasketLine): string | null => {
            if (isExtra) {
                if (isUnitReady(line)) return `already ready, too late for ${action}`;
                if (!isStarted(line)) return `needs ${steps[0]} first`;
                return stepsDone(this.state, line.basketId).includes(action) ? `${action} already done` : null;
            }
            const next = nextStep(this.state, line);
            if (!next) return "already ready";
            return next === action ? null : `needs ${next} next`;
        };

        const ids = units.map((l) => l.basketId).join(", ");
        let line: BasketLine | undefined;
        if (basketId?.trim()) {
            const wanted = basketId.trim().toUpperCase();
            line = units.find((l) => l.basketId.toUpperCase() === wanted);
            if (!line) {
                const other = this.state.basket.find((l) => l.basketId.toUpperCase() === wanted);
                throw new Error(other
                    ? `${other.basketId} is a ${itemOf(this.state, other.sku)?.name ?? "different item"}, not a ${name}; the ${name} units are ${ids}`
                    : `No basket id ${basketId.trim()}; the ${name} units are ${ids}`);
            }
            const reason = whyNot(line);
            if (reason) throw new Error(`${action} ${name} ${line.basketId}: ${reason}`);
        } else {
            const startedFirst = [...units.filter(isStarted), ...units.filter((l) => !isStarted(l))];
            line = startedFirst.find((l) => whyNot(l) === null);
            if (!line) throw new Error(`${action} ${name}: no unit can take it now (${units.map((l) => `${l.basketId} ${whyNot(l)}`).join("; ")})`);
        }

        if (!isExtra && action === steps[steps.length - 1]) line.status = "ready";
        line.currentPreparationStep = preparationStepText(action, details);
        line.stepsDone.push(action);
        this.log({ action, sku, basketId: line.basketId, ...details } as LogEntry);
    }

    // Payment

    async showTotal(): Promise<void> {
        if (paymentProgress(this.state).totalShown) throw new Error("The total has already been shown");
        if (!this.state.basket.length) throw new Error("The basket is empty");
        const pending = pendingPreparation(this.state);
        if (pending.length) {
            const details = this.state.basket
                .filter((l) => !isUnitReady(l))
                .map((l) => {
                    const who = itemOf(this.state, l.sku)?.type === "coffee" ? "the barista" : "the cooker";
                    return `${unitStatus(this.state, l)} (prepared by ${who})`;
                });
            throw new Error(`Not ready yet, switch hats to prepare: ${details.join("; ")}`);
        }
        this.state.payment.total = basketTotal(this.state);
        this.state.payment.totalShown = true;
        this.log({ action: "showTotal", total: this.state.payment.total });
    }

    async receiveCash(amount: number): Promise<void> {
        const p = this.readyToPay();
        if (!Number.isInteger(amount) || amount < p.total) throw new Error(`Cash must be at least the total, Rp ${p.total}; got ${amount}`);
        this.state.payment.paid = true;
        this.state.payment.paidBy = "cash";
        this.state.payment.cashReceived = amount;
        this.log({ action: "receiveCash", amount });
    }

    async giveChange(): Promise<void> {
        const p = paymentProgress(this.state);
        if (p.cash === undefined) throw new Error("No cash has been received");
        if (p.changeGiven) throw new Error("Change has already been given");
        if (p.changeDue <= 0) throw new Error("No change is due");
        this.state.payment.changeGiven = true;
        this.state.payment.change = p.changeDue;
        this.log({ action: "giveChange", change: p.changeDue });
    }

    async payByQris(): Promise<void> {
        const { total } = this.readyToPay();
        this.state.payment.paid = true;
        this.state.payment.paidBy = "qris";
        this.log({ action: "payByQris", amount: total });
    }

    async tapCard(): Promise<void> {
        const { total } = this.readyToPay();
        this.state.payment.paid = true;
        this.state.payment.paidBy = "card";
        this.log({ action: "tapCard", amount: total });
    }

    async printReceipt(): Promise<void> {
        const p = paymentProgress(this.state);
        if (!p.paid) throw new Error("The total has not been paid");
        if (p.changeDue > 0 && !p.changeGiven) throw new Error(`Give the change (Rp ${p.changeDue}) first`);
        if (p.receiptPrinted) throw new Error("The receipt has already been printed");
        this.state.payment.receiptPrinted = true;
        this.log({ action: "printReceipt" });
    }

    async bagItems(): Promise<void> {
        const p = paymentProgress(this.state);
        if (!p.receiptPrinted) throw new Error("Print the receipt first");
        if (p.bagged) throw new Error("The items are already bagged");
        this.state.payment.bagged = true;
        this.log({ action: "bagItems" });
    }

    /** Takes the basket off the stock and empties it: the sale is final. */
    async closeSale(): Promise<void> {
        if (!paymentProgress(this.state).bagged) throw new Error("Bag the items first");
        for (const line of this.state.basket) itemOf(this.state, line.sku)!.quantity -= 1;
        this.state.basket = [];
        this.state.payment.saleClosed = true;
        this.log({ action: "closeSale" });
    }

    /** Payment can be taken once the total is shown, and only once. */
    private readyToPay() {
        const p = paymentProgress(this.state);
        if (!p.totalShown) throw new Error("Show the total first");
        if (p.paid) throw new Error("The total has already been paid");
        return p;
    }
}

/** The example stock from README.md. */
export const exampleItems = (): Item[] => [
    { sku: "MN-WATER", name: "Mineral water", quantity: 24, price: 4_000, type: "other" },
    { sku: "SN-CHIPS", name: "Potato chips", quantity: 12, price: 12_000, type: "other" },
    { sku: "CF-LATTE", name: "Caffe latte", quantity: 20, price: 25_000, type: "coffee" },
    { sku: "FD-BENTO", name: "Chicken bento", quantity: 6, price: 35_000, type: "food" },
];
