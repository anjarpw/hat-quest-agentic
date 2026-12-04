import type { AgentConfig, Schema } from "./model.js";

export type * from "./model.js";
export { Config, type ToolSpec, type HatSpec, type QuestSpec } from "./helper/builder.js";

/** Session state for the Indomart cashier example. */
interface OrderState {
  items: Array<{ sku: string; kind: "coffee" | "food" | "other"; scanned: boolean; ready: boolean }>;
  total: number;
  paidAmount: number;
}

const schema = <P>(): Schema<P> => ({ parse: (input) => input as P });

export const sampleConfig: AgentConfig<OrderState> = {
  defaultSessionState: { items: [], total: 0, paidAmount: 0 },

  initialHats: ["cashier"],

  tools: {
    scan_item: {
      name: "scan_item",
      description: "Scan one item by barcode and add it to the order. Use for every requested item.",
      schema: schema<{ sku: string; kind: "coffee" | "food" | "other"; price: number }>(),
      fn: async (p, prev) => ({
        status: "patch",
        value: {
          items: [...prev.items, { sku: p.sku, kind: p.kind, scanned: true, ready: p.kind === "other" }],
          total: prev.total + p.price,
        },
      }),
      risk: "low",
    },
    brew: {
      name: "brew",
      description: "Brew one coffee item from the order. Not for food.",
      schema: schema<{ sku: string }>(),
      fn: async (p, prev) => {
        if (!prev.items.some((i) => i.sku === p.sku && i.kind === "coffee")) {
          return { status: "failed", reason: `No coffee with sku ${p.sku} in the order` };
        }
        return {
          status: "patch",
          value: { items: prev.items.map((i) => (i.sku === p.sku ? { ...i, ready: true } : i)) },
        };
      },
      timeoutMs: 120_000,
    },
    show_qris: {
      name: "show_qris",
      description: "Show the QRIS code for the order total and record the payment once confirmed.",
      schema: schema<{ amount: number; paymentId: string }>(),
      fn: async (p) => ({ status: "patch", value: { paidAmount: p.amount } }),
      risk: "high",
      preTool: async () => ({ verdict: "allow" }),
    },
  },

  hats: {
    cashier: {
      description: "Scans items and handles price questions",
      tools: ["scan_item"],
      contexts: [async () => "Missing barcodes, price disputes, promos"],
    },
    barista: {
      description: "Brews and packages coffee",
      tools: ["brew"],
      contexts: [async () => "Brewing and packaging recipes"],
    },
    payment: {
      description: "Takes payment",
      tools: ["show_qris"],
      contexts: [async () => "QRIS and cash procedures"],
    },
  },

  quests: {
    scanItems: {
      requires: [],
      hats: ["cashier"],
      definitionOfDone: ["All requested items are scanned"],
      validate: (s) => s.items.length > 0 && s.items.every((i) => i.scanned),
    },
    brewCoffee: {
      requires: ["scanItems"],
      hats: ["barista"],
      definitionOfDone: ["Every coffee item is brewed"],
      validate: (s) => s.items.filter((i) => i.kind === "coffee").every((i) => i.ready),
    },
    makePayment: {
      requires: ["scanItems", "brewCoffee"],
      hats: ["payment"],
      definitionOfDone: ["The total is paid"],
      validate: (s) => s.total > 0 && s.paidAmount >= s.total,
    },
  },

  guardrails: {
    query: async (q) =>
      q.trim() ? { verdict: "allow" } : { verdict: "reject", reason: "Empty query" },
    preInvocation: async (call) =>
      call.name === "show_qris" ? { verdict: "ask", reason: "Confirm payment" } : { verdict: "allow" },
  },

  limits: { maxSteps: 30, maxTimeMs: 5 * 60_000, maxCost: 1, maxSchemaRetries: 2 },

  resumingCheck: {
    show_qris: async (params: { amount: number }, prevState, prevCall) => ({
      state: { ...prevState, paidAmount: params.amount },
      call: { ...prevCall, status: "succeeded" },
    }),
  },
};

/**
 * Sample usage: drive the config by hand, the way a loop wrapper would.
 * Calls tools, merges their results into session state and checks quests in dependency order.
 */
export async function runSample(config: AgentConfig<OrderState> = sampleConfig): Promise<OrderState> {
  let state = config.defaultSessionState;
  const done = new Set<string>();

  const call = async (name: string, args: unknown) => {
    const tool = config.tools[name];
    if (!tool) throw new Error(`Unknown tool ${name}`);
    const result = await tool.fn(tool.schema.parse(args), state);
    if (result.status === "patch") state = { ...state, ...result.value };
    else if (result.status === "update") state = { ...state, ...result.apply(state) };
    else if (result.status === "replace") state = result.value;
    else console.log(`${name} failed: ${result.reason ?? "no reason"}`);
  };

  const complete = async (quest: string) => {
    const q = config.quests[quest]!;
    const ready = q.requires.every((r) => done.has(r));
    if (ready && (await q.validate(state))) done.add(quest);
    console.log(`${quest}: ${done.has(quest) ? "complete" : "not complete"}`);
  };

  // hat: cashier
  await call("scan_item", { sku: "latte", kind: "coffee", price: 25_000 });
  await call("scan_item", { sku: "sandwich", kind: "other", price: 15_000 });
  await complete("scanItems");

  // hat: barista
  await call("brew", { sku: "latte" });
  await complete("brewCoffee");

  // hat: payment (the preInvocation guardrail would ask a human first)
  await call("show_qris", { amount: state.total, paymentId: "pay-001" });
  await complete("makePayment");

  return state;
}
