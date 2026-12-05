// The FamilyMart cashier demo: one stateful class, see README.md.
// Every method is async, checks that it is allowed, appends one entry to the activity log, and throws
// (logging nothing) when it is not allowed. Only `scanItem` and `closeSale` change anything else.
// Callers name items by their human name (case-insensitive); the SKU stays an internal key.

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

export interface BasketLine {
    sku: string;
    quantity: number;
}

export type LogEntry =
    | { action: "scanItem"; sku: string; quantity: number }
    | { action: "placeCup" | "brewCoffee" | "addIce" | "sealLid"; sku: string }
    | { action: "addSyrup"; sku: string; syrupName: string }
    | { action: "unwrapFood" | "reheatFood" | "addCutlery"; sku: string }
    | { action: "showTotal"; total: number }
    | { action: "receiveCash"; amount: number }
    | { action: "giveChange"; change: number }
    | { action: "payByQris" | "tapCard"; amount: number }
    | { action: "printReceipt" | "bagItems" | "closeSale" };

export type Action = LogEntry["action"];

/** The plain object the mart keeps. */
export interface MartState {
    items: Item[];
    basket: BasketLine[];
    activityLog: LogEntry[];
}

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

// ---- Reading the state (pure, so quests and contexts can use them too) ----

/** Log entries of the current sale: everything after the last `closeSale`. */
export function currentSale(state: Readonly<MartState>): LogEntry[] {
    const log = state.activityLog;
    let i = log.length;
    while (i > 0 && log[i - 1]!.action !== "closeSale") i--;
    return log.slice(i);
}

const find = <T>(entries: LogEntry[], action: Action): T | undefined =>
    entries.find((e) => e.action === action) as T | undefined;

const did = (entries: LogEntry[], action: Action): boolean => entries.some((e) => e.action === action);

/** How many times `action` was done on `sku` in the current sale. */
const stepCount = (entries: LogEntry[], action: Action, sku: string): number =>
    entries.filter((e) => e.action === action && "sku" in e && e.sku === sku).length;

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

/** The item list as text, one line per item, for a prompt. */
export const describeItems = (state: Readonly<MartState>): string =>
    listItems(state)
        .map((i) => `- ${i.name} (${i.type}): Rp ${i.price.toLocaleString("en-US")}, ${i.inStock} in stock`)
        .join("\n");

/** What the agent may know about one basket line: no SKU. */
export interface BasketListing {
    name: string;
    type: ItemType;
    quantity: number;
    /** Price of one, in rupiah. */
    price: number;
    /** Price × quantity, in rupiah. */
    subtotal: number;
}

/** The items scanned into the basket, by human name, in scanning order. */
export const scannedItems = (state: Readonly<MartState>): BasketListing[] =>
    state.basket.map((line) => {
        const item = itemOf(state, line.sku);
        const price = item?.price ?? 0;
        return { name: item?.name ?? "unknown item", type: item?.type ?? "other", quantity: line.quantity, price, subtotal: price * line.quantity };
    });

export const basketQuantity = (state: Readonly<MartState>, sku: string): number =>
    state.basket.find((l) => l.sku === sku)?.quantity ?? 0;

/** The basket's total: each line's price × quantity, added up. */
export const basketTotal = (state: Readonly<MartState>): number =>
    state.basket.reduce((sum, l) => sum + (itemOf(state, l.sku)?.price ?? 0) * l.quantity, 0);

/** True when every unit of the SKU's basket quantity has been through its last preparation step. */
export function isReady(state: Readonly<MartState>, sku: string): boolean {
    const steps = PREPARATION[itemOf(state, sku)?.type ?? "other"];
    const last = steps[steps.length - 1];
    return !last || stepCount(currentSale(state), last, sku) >= basketQuantity(state, sku);
}

/** Names of the basket items that still need preparing. */
export const pendingPreparation = (state: Readonly<MartState>): string[] =>
    state.basket.filter((l) => !isReady(state, l.sku)).map((l) => itemOf(state, l.sku)?.name ?? l.sku);

/** How far the current sale's payment has got. */
export function paymentProgress(state: Readonly<MartState>) {
    const sale = currentSale(state);
    const total = find<{ total: number }>(sale, "showTotal")?.total;
    const cash = find<{ amount: number }>(sale, "receiveCash")?.amount;
    return {
        totalShown: total !== undefined,
        total: total ?? 0,
        cash,
        paid: cash !== undefined || did(sale, "payByQris") || did(sale, "tapCard"),
        changeDue: cash !== undefined && total !== undefined ? cash - total : 0,
        changeGiven: did(sale, "giveChange"),
        receiptPrinted: did(sale, "printReceipt"),
        bagged: did(sale, "bagItems"),
    };
}

const rupiah = (amount: number): string => `Rp ${amount.toLocaleString("en-US")}`;

/** One log entry as a plain sentence, naming items by their human name. */
export function narrate(state: Readonly<MartState>, entry: LogEntry): string {
    const name = (sku: string) => itemOf(state, sku)?.name ?? sku;
    switch (entry.action) {
        case "scanItem": return `Scanned ${entry.quantity} × ${name(entry.sku)} into the basket.`;
        case "placeCup": return `Placed a cup under the machine for a ${name(entry.sku)}.`;
        case "brewCoffee": return `Brewed a ${name(entry.sku)} into the cup.`;
        case "addSyrup": return `Added ${entry.syrupName} syrup to a ${name(entry.sku)}.`;
        case "addIce": return `Added ice to a ${name(entry.sku)}.`;
        case "sealLid": return `Sealed the lid on a ${name(entry.sku)}.`;
        case "unwrapFood": return `Unwrapped a ${name(entry.sku)}.`;
        case "reheatFood": return `Reheated a ${name(entry.sku)} in the microwave.`;
        case "addCutlery": return `Added cutlery to a ${name(entry.sku)}.`;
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

export const printNarrator: Narrator = (sentence) => console.log(`  🗣  ${sentence}`);

export class Mart {
    readonly state: MartState;

    constructor(items: Item[], private readonly narrator: Narrator = printNarrator) {
        this.state = { items: items.map((i) => ({ ...i })), basket: [], activityLog: [] };
    }

    /** A deep copy of the state, safe to hand out. */
    snapshot(): MartState {
        return structuredClone(this.state);
    }

    /** Records the entry and tells the narrator what happened, in words. */
    private log(entry: LogEntry): void {
        this.state.activityLog.push(entry);
        this.narrator?.(narrate(this.state, entry));
    }

    /** The item with this name; throws, listing what is sold, when there is none. */
    private itemNamed(name: string): Item {
        const item = itemNamed(this.state, name);
        if (!item) throw new Error(`No item called "${name}"; the mart sells: ${this.state.items.map((i) => i.name).join(", ")}`);
        return item;
    }

    /** The items the mart sells, without SKUs. */
    listItems(): ItemListing[] {
        return listItems(this.state);
    }

    /** The items scanned into the basket so far, with quantities and subtotals. Changes nothing and logs nothing. */
    async showScannedItemsInBasket(): Promise<BasketListing[]> {
        const lines = scannedItems(this.state);
        this.narrator?.(
            lines.length === 0
                ? "The basket is empty."
                : `The basket holds ${lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}: ${rupiah(basketTotal(this.state))} in all.`,
        );
        return lines;
    }

    // Scanning

    async scanItem(itemName: string, quantity = 1): Promise<void> {
        const item = this.itemNamed(itemName);
        const sku = item.sku;
        if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`Quantity must be a whole number of at least 1, got ${quantity}`);
        if (paymentProgress(this.state).totalShown) throw new Error("Payment has started: no more scanning for this sale");
        const inBasket = basketQuantity(this.state, sku);
        if (inBasket + quantity > item.quantity) {
            throw new Error(`Only ${item.quantity} ${item.name} in stock; the basket already has ${inBasket}`);
        }

        const line = this.state.basket.find((l) => l.sku === sku);
        if (line) line.quantity += quantity;
        else this.state.basket.push({ sku, quantity });
        this.log({ action: "scanItem", sku, quantity });
    }

    // Preparation: one unit per call

    async placeCup(itemName: string): Promise<void> { this.prepare("coffee", "placeCup", itemName); }
    async brewCoffee(itemName: string): Promise<void> { this.prepare("coffee", "brewCoffee", itemName); }
    async addSyrup(itemName: string, syrupName: string): Promise<void> {
        if (!syrupName.trim()) throw new Error("addSyrup needs a syrup name");
        this.prepare("coffee", "addSyrup", itemName, { syrupName });
    }
    async addIce(itemName: string): Promise<void> { this.prepare("coffee", "addIce", itemName); }
    async sealLid(itemName: string): Promise<void> { this.prepare("coffee", "sealLid", itemName); }

    async unwrapFood(itemName: string): Promise<void> { this.prepare("food", "unwrapFood", itemName); }
    async reheatFood(itemName: string): Promise<void> { this.prepare("food", "reheatFood", itemName); }
    async addCutlery(itemName: string): Promise<void> { this.prepare("food", "addCutlery", itemName); }

    /**
     * A step is allowed while it has been done fewer times than the step before it (the first: than the basket quantity).
     * An extra is allowed while a unit has started (first step) and is not finished (last step), at most once per unit.
     */
    private prepare(type: "coffee" | "food", action: Action, itemName: string, details: object = {}): void {
        console.log("PREPARE is called", type, action, itemName, details)
        const item = this.itemNamed(itemName);
        const { sku, name } = item;
        if (item.type !== type) throw new Error(`${action} is for ${type} items; ${name} is ${item.type}`);
        const quantity = basketQuantity(this.state, sku);
        if (!quantity) throw new Error(`${name} is not in the basket`);

        const steps = PREPARATION[type];
        const index = steps.indexOf(action);
        const sale = currentSale(this.state);
        const done = stepCount(sale, action, sku);

        if (EXTRAS[type].includes(action)) {
            const first = steps[0]!;
            const last = steps[steps.length - 1]!;
            const started = stepCount(sale, first, sku);
            if (started - stepCount(sale, last, sku) <= 0) throw new Error(`${action} ${name}: needs a unit after ${first} and before ${last}`);
            if (done >= started) throw new Error(`${action} ${name}: already done for every unit that went through ${first} (${done})`);
            this.log({ action, sku, ...details } as LogEntry);
            return;
        }
        const previous = steps[index - 1];
        const allowed = previous ? stepCount(sale, previous, sku) : quantity;
        if (done >= allowed) {
            throw new Error(previous
                ? `${action} ${name}: needs ${previous} first (${done} of ${allowed} done)`
                : `${action} ${name}: all ${quantity} already started`);
        }
        this.log({ action, sku } as LogEntry);
    }

    // Payment

    async showTotal(): Promise<void> {
        if (paymentProgress(this.state).totalShown) throw new Error("The total has already been shown");
        if (!this.state.basket.length) throw new Error("The basket is empty");
        const pending = pendingPreparation(this.state);
        if (pending.length) throw new Error(`Not ready yet: ${pending.join(", ")}`);
        this.log({ action: "showTotal", total: basketTotal(this.state) });
    }

    async receiveCash(amount: number): Promise<void> {
        const p = this.readyToPay();
        if (!Number.isInteger(amount) || amount < p.total) throw new Error(`Cash must be at least the total, Rp ${p.total}; got ${amount}`);
        this.log({ action: "receiveCash", amount });
    }

    async giveChange(): Promise<void> {
        const p = paymentProgress(this.state);
        if (p.cash === undefined) throw new Error("No cash has been received");
        if (p.changeGiven) throw new Error("Change has already been given");
        if (p.changeDue <= 0) throw new Error("No change is due");
        this.log({ action: "giveChange", change: p.changeDue });
    }

    async payByQris(): Promise<void> {
        this.log({ action: "payByQris", amount: this.readyToPay().total });
    }

    async tapCard(): Promise<void> {
        this.log({ action: "tapCard", amount: this.readyToPay().total });
    }

    async printReceipt(): Promise<void> {
        const p = paymentProgress(this.state);
        if (!p.paid) throw new Error("The total has not been paid");
        if (p.changeDue > 0 && !p.changeGiven) throw new Error(`Give the change (Rp ${p.changeDue}) first`);
        if (p.receiptPrinted) throw new Error("The receipt has already been printed");
        this.log({ action: "printReceipt" });
    }

    async bagItems(): Promise<void> {
        const p = paymentProgress(this.state);
        if (!p.receiptPrinted) throw new Error("Print the receipt first");
        if (p.bagged) throw new Error("The items are already bagged");
        this.log({ action: "bagItems" });
    }

    /** Takes the basket off the stock and empties it: the sale is final. */
    async closeSale(): Promise<void> {
        if (!paymentProgress(this.state).bagged) throw new Error("Bag the items first");
        for (const line of this.state.basket) itemOf(this.state, line.sku)!.quantity -= line.quantity;
        this.state.basket = [];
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
