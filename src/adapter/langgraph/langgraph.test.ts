import { test } from "node:test";
import assert from "node:assert/strict";
import { AIMessage, type BaseMessage, ToolMessage } from "@langchain/core/messages";
import { Command, MemorySaver } from "@langchain/langgraph";
import type { ModelToolSpec } from "../../model.js";
import { generateLangraphProcess, LangraphProcess, type ToolCallingModel } from "./langgraph.js";
import type { FlowChangeUpdate } from "../contract.js";
import type { AgentConfig, BusinessProcessTool, GuardrailVerdict } from "../../model.js";

// ---------------------------------------------------------------------------
// Fake model: returns scripted replies in order (an Error is thrown instead).
// ---------------------------------------------------------------------------

const fakeModel = (...replies: Array<AIMessage | Error>) => {
    const seen = { tools: [] as ModelToolSpec[][], inputs: [] as BaseMessage[][] };
    const model: ToolCallingModel = {
        bindTools(tools) {
            seen.tools.push(tools);
            return {
                invoke: async (messages) => {
                    seen.inputs.push(messages);
                    const reply = replies.shift() ?? new AIMessage("done");
                    if (reply instanceof Error) throw reply;
                    return reply;
                },
            };
        },
    };
    return { model, seen };
};

/** A model that answers in plain text straight away. */
const answers = (text = "ok") => fakeModel(new AIMessage(text)).model;

/** An AI reply picking these tool calls; ids default to c0, c1... */
const picks = (...calls: Array<{ name: string; args?: Record<string, unknown>; id?: string }>) =>
    new AIMessage({
        content: "",
        tool_calls: calls.map((c, i) => ({ id: c.id ?? `c${i}`, name: c.name, args: c.args ?? {}, type: "tool_call" as const })),
    });

const toolMessages = (messages: BaseMessage[]) => messages.filter((m): m is ToolMessage => m instanceof ToolMessage);

const makeConfig = (query?: (q: string) => Promise<GuardrailVerdict>): AgentConfig<{ n: number }> => ({
    defaultSessionState: { n: 0 },
    tools: {},
    hats: { worker: { description: "Does work", tools: [], contexts: [] } },
    quests: {},
    initialHats: ["worker"],
    guardrails: query ? { query } : {},
});

test("step 1: allowed query is trimmed and added to messages", async () => {
    const graph = generateLangraphProcess(makeConfig(async () => ({ verdict: "allow" })), { model: answers() });
    const out = await graph.invoke({ query: "  buy a latte  " });
    assert.equal(out.halt, null);
    assert.equal(out.query, "buy a latte");
    assert.equal(out.messages.length, 2); // the query, then the model's answer
    assert.equal(out.messages[0]!.content, "buy a latte");
});

test("step 1: no query guardrail means allow", async () => {
    const out = await generateLangraphProcess(makeConfig(), { model: answers() }).invoke({ query: "hi" });
    assert.equal(out.halt, null);
});

test("step 1.1: empty query halts before the guardrail runs", async () => {
    let called = false;
    const graph = generateLangraphProcess(makeConfig(async () => ((called = true), { verdict: "allow" })));
    const out = await graph.invoke({ query: "   " });
    assert.deepEqual(out.halt, { step: "query", reason: "Query is empty" });
    assert.equal(called, false);
    assert.equal(out.messages.length, 0);
});

test("step 1.2 (query): rejected query halts the run with step and reason", async () => {
    const graph = generateLangraphProcess(makeConfig(async () => ({ verdict: "reject", reason: "Off topic" })));
    const out = await graph.invoke({ query: "write me a poem" });
    assert.deepEqual(out.halt, { step: "query", reason: "Off topic" });
    assert.equal(out.messages.length, 0);
});

test("step 1.2 (query): a throwing guardrail fails closed", async () => {
    const graph = generateLangraphProcess(makeConfig(async () => { throw new Error("boom"); }));
    const out = await graph.invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "query", reason: "Guardrail failed: boom" });
});

test("step 1.2 (query): ask pauses the run, approval resumes it", async () => {
    const graph = generateLangraphProcess(
        makeConfig(async () => ({ verdict: "ask", reason: "Unusual request" })),
        { checkpointer: new MemorySaver(), model: answers() },
    );
    const cfg = { configurable: { thread_id: "approve" } };

    const paused = await graph.invoke({ query: "refund everything" }, cfg);
    const interrupts = (paused as any).__interrupt__;
    assert.equal(interrupts?.length, 1);
    assert.deepEqual(interrupts[0].value, { step: "query", reason: "Unusual request", subject: "refund everything" });

    const out = await graph.invoke(new Command({ resume: { approved: true } }), cfg);
    assert.equal(out.halt, null);
    assert.equal(out.messages.length, 2);
});

test("step 1.2 (query): ask then denial halts the run", async () => {
    const graph = generateLangraphProcess(
        makeConfig(async () => ({ verdict: "ask", reason: "Unusual request" })),
        { checkpointer: new MemorySaver() },
    );
    const cfg = { configurable: { thread_id: "deny" } };

    await graph.invoke({ query: "refund everything" }, cfg);
    const out = await graph.invoke(new Command({ resume: { approved: false, reason: "Manager said no" } }), cfg);
    assert.deepEqual(out.halt, { step: "query", reason: "Manager said no" });
    assert.equal(out.messages.length, 0);
});

// ---------------------------------------------------------------------------
// Step 2: adjust hat
// ---------------------------------------------------------------------------

type S = { n: number };
const tool = (name: string) => ({ name, description: name, schema: { parse: (x: unknown) => x }, fn: async () => ({ status: "failed" as const }) });

const makeHatConfig = (over: Partial<AgentConfig<S>> = {}): AgentConfig<S> => ({
    defaultSessionState: { n: 7 },
    tools: { pay: tool("pay"), refund: tool("refund") },
    hats: {
        cashier: { description: "Takes payments", tools: ["pay"], contexts: [async (s) => `n=${s.n}`] },
        manager: { description: "Handles refunds", tools: ["pay", "refund"], contexts: [async () => "be careful"] },
    },
    quests: {},
    initialHats: ["cashier"],
    ...over,
});

test("step 2: initial hats load their tools and contexts", async () => {
    const out = await generateLangraphProcess(makeHatConfig(), { model: answers() }).invoke({ query: "hi" });
    assert.equal(out.halt, null);
    assert.deepEqual(out.hats, ["cashier"]);
    assert.deepEqual(out.activeTools, ["pay"]);
    assert.deepEqual(out.contexts, ["n=7"]);
    assert.equal(out.requestedHats, null);
});

test("step 2: several hats give the union of tools and contexts", async () => {
    const out = await generateLangraphProcess(makeHatConfig({ initialHats: ["cashier", "manager", "cashier"] })).invoke({ query: "hi" });
    assert.deepEqual(out.hats, ["cashier", "manager"]);
    assert.deepEqual(out.activeTools, ["pay", "refund"]);
    assert.deepEqual(out.contexts, ["n=7", "be careful"]);
});

test("step 2.1: unknown hat halts the run", async () => {
    const out = await generateLangraphProcess(makeHatConfig({ initialHats: ["chef"] })).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "hat", reason: "Unknown hat(s): chef" });
});

test("step 2.1: no hats halts the run", async () => {
    const out = await generateLangraphProcess(makeHatConfig({ initialHats: [] })).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "hat", reason: "No hats requested" });
});

test("step 2.2 (hat): guardrail sees the hats and state; reject halts", async () => {
    let seen: unknown;
    const out = await generateLangraphProcess(makeHatConfig({
        guardrails: { hat: async (hats, state) => ((seen = { hats, state }), { verdict: "reject", reason: "No managers today" }) },
    })).invoke({ query: "hi" });
    assert.deepEqual(seen, { hats: ["cashier"], state: { n: 7 } });
    assert.deepEqual(out.halt, { step: "hat", reason: "No managers today" });
    assert.deepEqual(out.activeTools, []);
});

test("step 2.2 (hat): ask pauses, approval loads the hats", async () => {
    const graph = generateLangraphProcess(
        makeHatConfig({ guardrails: { hat: async () => ({ verdict: "ask", reason: "Check hats" }) } }),
        { checkpointer: new MemorySaver(), model: answers() },
    );
    const cfg = { configurable: { thread_id: "hat-approve" } };
    const paused = await graph.invoke({ query: "hi" }, cfg);
    assert.deepEqual((paused as any).__interrupt__[0].value, { step: "hat", reason: "Check hats", subject: ["cashier"] });

    const out = await graph.invoke(new Command({ resume: { approved: true } }), cfg);
    assert.equal(out.halt, null);
    assert.deepEqual(out.activeTools, ["pay"]);
});

test("step 2.3: a hat naming an unknown tool halts the run", async () => {
    const cfg = makeHatConfig();
    cfg.hats.cashier!.tools.push("ghost");
    const out = await generateLangraphProcess(cfg).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "tool", reason: "Unknown tool(s): ghost" });
});

test("step 2.3: a failing context loader halts the run", async () => {
    const cfg = makeHatConfig();
    cfg.hats.cashier!.contexts = [async () => { throw new Error("db down"); }];
    const out = await generateLangraphProcess(cfg).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "tool", reason: "Context failed to load: db down" });
});

// ---------------------------------------------------------------------------
// Step 3: LLM
// ---------------------------------------------------------------------------

type Biz = BusinessProcessTool<S>;
const biz = (name: string, fn: Biz["fn"], extra: Partial<Biz> = {}): Biz =>
    ({ name, description: `${name} tool`, schema: { parse: (x: unknown) => x }, fn, ...extra });

/** Hat `clerk` wears every given tool, hat `boss` wears none. State starts at { n: 1 }. */
const makeToolConfig = (tools: Biz[], over: Partial<AgentConfig<S>> = {}): AgentConfig<S> => ({
    defaultSessionState: { n: 1 },
    tools: Object.fromEntries(tools.map((t) => [t.name, t])),
    hats: {
        clerk: { description: "Does the paperwork", tools: tools.map((t) => t.name), contexts: [] },
        boss: { description: "Signs off", tools: [], contexts: [] },
    },
    quests: {},
    initialHats: ["clerk"],
    ...over,
});

test("step 3: no model halts at llm", async () => {
    const out = await generateLangraphProcess(makeHatConfig()).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "llm", reason: "No model configured" });
});

test("step 3: offers the worn hats' tools plus control flow tools", async () => {
    const { model, seen } = fakeModel(new AIMessage("ok"));
    await generateLangraphProcess(makeHatConfig(), { model }).invoke({ query: "hi" });
    assert.deepEqual(seen.tools[0]!.map((t) => t.name), ["pay", "changeHats", "remember", "retrieve"]);
});

test("step 3: markQuestAsComplete is offered only when there are quests", async () => {
    const { model, seen } = fakeModel(new AIMessage("ok"));
    const quests = { open: { requires: [], hats: [], definitionOfDone: ["opened"], validate: () => true } };
    await generateLangraphProcess(makeHatConfig({ quests }), { model }).invoke({ query: "hi" });
    assert.ok(seen.tools[0]!.some((t) => t.name === "markQuestAsComplete"));
});

test("step 3: the model sees a system prompt with hats and context, then the query", async () => {
    const { model, seen } = fakeModel(new AIMessage("ok"));
    await generateLangraphProcess(makeHatConfig(), { model }).invoke({ query: "hi" });
    const [system, human, ...rest] = seen.inputs[0]!;
    assert.equal(rest.length, 0);
    assert.equal(human!.content, "hi");
    const prompt = String(system!.content);
    assert.match(prompt, /## Hats you wear\n- cashier: Takes payments/);
    assert.match(prompt, /## Other hats[^\n]*\n- manager: Handles refunds/);
    assert.match(prompt, /## Context\nn=7/);
});

test("step 3: a plain-text reply is the response; steps and cost are counted", async () => {
    const reply = new AIMessage({ content: "All done", usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } });
    const out = await generateLangraphProcess(makeHatConfig(), { model: fakeModel(reply).model }).invoke({ query: "hi" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "All done");
    assert.equal(out.steps, 1);
    assert.equal(out.cost, 15);
    assert.deepEqual(out.calls, []);
});

test("step 3: costOf overrides the token count", async () => {
    const out = await generateLangraphProcess(makeHatConfig(), { model: answers(), costOf: () => 0.25 }).invoke({ query: "hi" });
    assert.equal(out.cost, 0.25);
});

test("step 3: a tool the hats do not give is refused and the model retries", async () => {
    const { model, seen } = fakeModel(picks({ name: "refund" }), new AIMessage("sorry"));
    const out = await generateLangraphProcess(makeHatConfig(), { model }).invoke({ query: "hi" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "sorry");
    assert.equal(seen.inputs.length, 2);
    const [err] = toolMessages(seen.inputs[1]!);
    assert.equal(err!.tool_call_id, "c0");
    assert.equal(err!.content, "Tool refund is not available with the hats you wear");
    assert.equal(err!.status, "error");
});

test("step 3: too many invalid attempts halt the run", async () => {
    const { model, seen } = fakeModel(picks({ name: "ghost" }), picks({ name: "ghost" }), new AIMessage("never"));
    const out = await generateLangraphProcess(makeHatConfig({ limits: { maxSchemaRetries: 1 } }), { model }).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "llm", reason: "Invalid tool call after 2 attempt(s): ghost: Unknown tool: ghost" });
    assert.equal(seen.inputs.length, 2);
    assert.deepEqual(out.calls, []);
});

test("step 3: changeHats with another call is refused; the valid call is not run", async () => {
    const { model, seen } = fakeModel(picks({ name: "changeHats", args: { hats: ["manager"] } }, { name: "pay" }));
    await generateLangraphProcess(makeHatConfig(), { model }).invoke({ query: "hi" });
    const [hatErr, payErr] = toolMessages(seen.inputs[1]!);
    assert.equal(hatErr!.content, "changeHats must be called alone");
    assert.match(String(payErr!.content), /^Not run: another call in this turn was invalid/);
});

test("step 3: control flow arguments are checked", async () => {
    const { model, seen } = fakeModel(picks({ name: "changeHats", args: { hats: ["chef"] } }), picks({ name: "remember", args: { keys: ["k"] } }));
    await generateLangraphProcess(makeHatConfig(), { model }).invoke({ query: "hi" });
    assert.equal(toolMessages(seen.inputs[1]!)[0]!.content, "Unknown hat(s): chef");
    assert.equal(toolMessages(seen.inputs[2]!)[1]!.content, "note must be a non-empty string");
});

test("step 3: arguments failing the schema are refused", async () => {
    const strict = biz("pay", async () => ({ status: "failed" }), { schema: { parse: () => { throw new Error("amount is required"); } } });
    const { model } = fakeModel(picks({ name: "pay" }));
    const out = await generateLangraphProcess(makeToolConfig([strict], { limits: { maxSchemaRetries: 0 } }), { model }).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "llm", reason: "Invalid tool call after 1 attempt(s): pay: Invalid arguments: amount is required" });
});

test("step 3: schema-parsed arguments are what the tool receives", async () => {
    let got: unknown;
    const pay = biz("pay", async (p) => ((got = p), { status: "failed" }), { schema: { parse: (x: any) => ({ cents: Number(x.cents) }) } });
    const { model } = fakeModel(picks({ name: "pay", args: { cents: "250" } }));
    await generateLangraphProcess(makeToolConfig([pay]), { model }).invoke({ query: "hi" });
    assert.deepEqual(got, { cents: 250 });
});

test("step 3: malformed calls from the provider are refused", async () => {
    const reply = new AIMessage({
        content: "",
        invalid_tool_calls: [{ id: "bad", name: "pay", args: "{oops", error: "bad json", type: "invalid_tool_call" }],
    });
    const out = await generateLangraphProcess(makeHatConfig({ limits: { maxSchemaRetries: 0 } }), { model: fakeModel(reply).model }).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "llm", reason: "Invalid tool call after 1 attempt(s): pay: Malformed call: bad json" });
});

test("step 3: a throwing model halts the run", async () => {
    const out = await generateLangraphProcess(makeHatConfig(), { model: fakeModel(new Error("rate limited")).model }).invoke({ query: "hi" });
    assert.deepEqual(out.halt, { step: "llm", reason: "Model call failed: rate limited" });
    assert.equal(out.steps, 1);
});

// ---------------------------------------------------------------------------
// Step 4: tool invocation
// ---------------------------------------------------------------------------

/** Runs one turn: the model picks `calls`, then the tools run. */
const runTurn = (cfg: AgentConfig<S>, calls: Parameters<typeof picks>, input: Record<string, unknown> = {}) =>
    generateLangraphProcess(cfg, { model: fakeModel(picks(...calls)).model }).invoke({ query: "go", ...input });

test("step 4.4: patch, update and replace merge in call order", async () => {
    const tools = [
        biz("bump", async () => ({ status: "update", apply: (s) => ({ n: s.n + 1 }) })),
        biz("scale", async () => ({ status: "update", apply: (s) => ({ n: s.n * 10 }) })),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "bump" }, { name: "scale" }]);
    assert.equal(out.halt, null);
    assert.deepEqual(out.data, { n: 20 });
    assert.deepEqual(toolMessages(out.messages).map((m) => m.status), ["success", "success"]);
    assert.deepEqual(toolMessages(out.messages).map((m) => m.content), ['Succeeded: {"n":2}', 'Succeeded: {"n":20}']);
});

test("step 4.4: patch then replace", async () => {
    const tools = [
        biz("set", async () => ({ status: "patch", value: { n: 5 } })),
        biz("reset", async () => ({ status: "replace", value: { n: 0 } })),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "set" }, { name: "reset" }]);
    assert.deepEqual(out.data, { n: 0 });
    assert.deepEqual(toolMessages(out.messages).map((m) => m.content), ['Succeeded: {"n":5}', "Succeeded: state replaced"]);
});

test("step 4.2: tools run against the state at the start of the turn", async () => {
    const seen: number[] = [];
    const tools = [
        biz("a", async (_, s) => (seen.push(s.n), { status: "patch", value: { n: 5 } })),
        biz("b", async (_, s) => (seen.push(s.n), { status: "patch", value: { n: 9 } })),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "a" }, { name: "b" }]);
    assert.deepEqual(seen, [1, 1]);
    assert.deepEqual(out.data, { n: 9 });
});

test("step 4.2: a throwing tool fails without stopping the run", async () => {
    const tools = [
        biz("boom", async () => { throw new Error("card declined"); }),
        biz("set", async () => ({ status: "patch", value: { n: 3 } })),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "boom" }, { name: "set" }]);
    assert.equal(out.halt, null);
    assert.deepEqual(out.data, { n: 3 });
    assert.deepEqual(toolMessages(out.messages).map((m) => m.status), ["error", "success"]);
    const [msg] = toolMessages(out.messages);
    assert.equal(msg!.content, "Failed: card declined");
    assert.equal(msg!.status, "error");
});

test("step 4.2: a slow tool times out", async () => {
    const slow = biz("slow", () => new Promise((r) => setTimeout(() => r({ status: "patch", value: { n: 9 } }), 200)), { timeoutMs: 10 });
    const out = await runTurn(makeToolConfig([slow]), [{ name: "slow" }]);
    assert.deepEqual(out.data, { n: 1 });
    assert.equal(toolMessages(out.messages)[0]!.content, "Failed: slow timed out after 10 ms");
});

test("step 4.4: a failed result without a reason, and an update whose apply throws", async () => {
    const tools = [
        biz("nope", async () => ({ status: "failed" })),
        biz("bad", async () => ({ status: "update", apply: () => { throw new Error("negative"); } })),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "nope" }, { name: "bad" }]);
    assert.deepEqual(out.data, { n: 1 });
    assert.deepEqual(toolMessages(out.messages).map((m) => m.content), ["Failed", "Failed to apply result: negative"]);
});

test("step 4.1 (preTool): reject halts before any tool runs", async () => {
    let ran = false;
    const tools = [
        biz("set", async () => ((ran = true), { status: "patch", value: { n: 2 } })),
        biz("guarded", async () => ((ran = true), { status: "failed" }), {
            preTool: async (p: any) => ({ verdict: "reject", reason: `Too much: ${p.amount}` }),
        }),
    ];
    const out = await runTurn(makeToolConfig(tools), [{ name: "set" }, { name: "guarded", args: { amount: 900 } }]);
    assert.deepEqual(out.halt, { step: "preTool", reason: "Too much: 900" });
    assert.equal(ran, false);
    assert.deepEqual(out.data, { n: 1 });
    const msgs = toolMessages(out.messages);
    assert.equal(msgs.length, 2);
    for (const m of msgs) assert.equal(m.content, "Run stopped at preTool: Too much: 900");
});

test("step 4.1 (preInvocation): guards control flow calls too", async () => {
    let seen: unknown;
    const cfg = makeToolConfig([], {
        guardrails: { preInvocation: async (call) => ((seen = call), { verdict: "reject", reason: "No notes" }) },
    });
    const out = await runTurn(cfg, [{ name: "remember", args: { keys: ["k"], note: "x" } }]);
    assert.deepEqual(out.halt, { step: "preInvocation", reason: "No notes" });
    assert.deepEqual(seen, { id: "c0", name: "remember", args: { keys: ["k"], note: "x" }, status: "unresolved" });
    assert.deepEqual(out.memory, {});
});

test("step 4.3 (postInvocation): reject merges nothing", async () => {
    let seen: unknown;
    const cfg = makeToolConfig([biz("set", async () => ({ status: "patch", value: { n: 4 } }))], {
        guardrails: { postInvocation: async (call, result) => ((seen = { name: call.name, result }), { verdict: "reject", reason: "Leaks data" }) },
    });
    const out = await runTurn(cfg, [{ name: "set" }]);
    assert.deepEqual(out.halt, { step: "postInvocation", reason: "Leaks data" });
    assert.deepEqual(seen, { name: "set", result: { status: "patch", value: { n: 4 } } });
    assert.deepEqual(out.data, { n: 1 });
});

test("step 4.3 (postTool): reject halts", async () => {
    const set = biz("set", async () => ({ status: "patch", value: { n: 4 } }), {
        postTool: async () => ({ verdict: "reject", reason: "Odd result" }),
    });
    const out = await runTurn(makeToolConfig([set]), [{ name: "set" }]);
    assert.deepEqual(out.halt, { step: "postTool", reason: "Odd result" });
    assert.deepEqual(out.data, { n: 1 });
});

test("step 4.1 (preInvocation): ask pauses, approval runs the tool without repeating the paused model turn", async () => {
    const { model, seen } = fakeModel(picks({ name: "set", args: { n: 6 } }));
    const graph = generateLangraphProcess(
        makeToolConfig([biz("set", async (p: any) => ({ status: "patch", value: { n: p.n } }))], {
            guardrails: { preInvocation: async () => ({ verdict: "ask", reason: "Confirm" }) },
        }),
        { checkpointer: new MemorySaver(), model },
    );
    const cfg = { configurable: { thread_id: "pre-ask" } };
    const paused = await graph.invoke({ query: "go" }, cfg);
    assert.deepEqual((paused as any).__interrupt__[0].value, {
        step: "preInvocation", reason: "Confirm",
        subject: { id: "c0", name: "set", args: { n: 6 }, status: "unresolved" },
    });

    const out = await graph.invoke(new Command({ resume: { approved: true } }), cfg);
    assert.equal(out.halt, null);
    assert.deepEqual(out.data, { n: 6 });
    // One call before the pause, one after the tool ran (the final answer); the paused turn is not repeated.
    assert.equal(seen.inputs.length, 2);
    assert.equal(toolMessages(seen.inputs[1]!)[0]!.content, 'Succeeded: {"n":6}');
});

test("step 4.3 (postInvocation): ask pauses after the tool ran, approval merges without running it again", async () => {
    const { model } = fakeModel(picks({ name: "set", args: { n: 7 } }));
    let runs = 0;
    const graph = generateLangraphProcess(
        makeToolConfig([biz("set", async (p: any) => (runs++, { status: "patch", value: { n: p.n } }))], {
            guardrails: { postInvocation: async () => ({ verdict: "ask", reason: "Check result" }) },
        }),
        { checkpointer: new MemorySaver(), model },
    );
    const cfg = { configurable: { thread_id: "post-ask" } };
    const paused = await graph.invoke({ query: "go" }, cfg);
    assert.equal((paused as any).__interrupt__[0].value.step, "postInvocation");
    assert.equal(runs, 1);

    const out = await graph.invoke(new Command({ resume: { approved: true } }), cfg);
    assert.equal(out.halt, null);
    assert.deepEqual(out.data, { n: 7 });
    assert.equal(runs, 1);
    assert.deepEqual(out.results, []);
});

test("step 4.4: remember adds to memory and retrieve reads old and new notes", async () => {
    const out = await runTurn(
        makeToolConfig([]),
        [{ name: "remember", args: { keys: ["cust", "vip"], note: "likes oat milk" } }, { name: "retrieve", args: { keys: ["cust"] } }],
        { memory: { cust: ["regular"] } },
    );
    assert.deepEqual(out.memory, { cust: ["regular", "likes oat milk"], vip: ["likes oat milk"] });
    const [remembered, retrieved] = toolMessages(out.messages);
    assert.equal(remembered!.content, "Remembered under cust, vip.");
    assert.deepEqual(JSON.parse(String(retrieved!.content)), { cust: ["regular", "likes oat milk"] });
});

test("step 4.4: changeHats takes effect on the next turn", async () => {
    const { model, seen } = fakeModel(picks({ name: "changeHats", args: { hats: ["boss"] } }));
    const out = await generateLangraphProcess(makeToolConfig([biz("set", async () => ({ status: "failed" }))]), { model }).invoke({ query: "go" });
    assert.deepEqual(seen.tools[0]!.map((t) => t.name), ["set", "changeHats", "remember", "retrieve"]);
    assert.deepEqual(seen.tools[1]!.map((t) => t.name), ["changeHats", "remember", "retrieve"]);
    assert.deepEqual(out.hats, ["boss"]);
    assert.equal(out.requestedHats, null);
    assert.equal(toolMessages(out.messages)[0]!.content, "Hat change to boss requested; it takes effect on your next turn.");
});

test("step 4.4: markQuestAsComplete checks requires and validate", async () => {
    const quests = {
        order: { requires: [], hats: [], definitionOfDone: ["n is 5"], validate: (s: S) => s.n === 5 },
        pay: { requires: ["order"], hats: [], definitionOfDone: ["n is 5"], validate: (s: S) => s.n === 5 },
        ship: { requires: ["pay"], hats: [], definitionOfDone: ["never"], validate: () => false },
        audit: { requires: [], hats: [], definitionOfDone: [], validate: (): boolean => { throw new Error("no auditor"); } },
    };
    const set = biz("set", async () => ({ status: "patch", value: { n: 5 } }));
    const out = await runTurn(makeToolConfig([set], { quests }), [
        { name: "markQuestAsComplete", args: { quest: "pay" } }, // order not done yet
        { name: "set" },
        { name: "markQuestAsComplete", args: { quest: "order" } }, // sees the patch above
        { name: "markQuestAsComplete", args: { quest: "pay" } }, // order now done this turn
        { name: "markQuestAsComplete", args: { quest: "ship" } },
        { name: "markQuestAsComplete", args: { quest: "audit" } },
    ]);
    assert.deepEqual(out.checklist, { order: true, pay: true, ship: false, audit: false });
    assert.deepEqual(toolMessages(out.messages).map((m) => m.content), [
        "Quest pay requires order to be complete first.",
        'Succeeded: {"n":5}',
        "Quest order is complete.",
        "Quest pay is complete.",
        "Quest ship is not done yet: never",
        "Quest audit could not be validated: no auditor",
    ]);
    assert.deepEqual(toolMessages(out.messages).map((m) => m.status), ["error", "success", "success", "success", "error", "error"]);
});

test("step 4.4: every tool message answers its call id", async () => {
    const tools = [biz("a", async () => ({ status: "failed" })), biz("b", async () => ({ status: "failed" }))];
    const out = await runTurn(makeToolConfig(tools), [{ name: "a", id: "x1" }, { name: "b", id: "x2" }]);
    assert.deepEqual(toolMessages(out.messages).map((m) => m.tool_call_id), ["x1", "x2"]);
});

// ---------------------------------------------------------------------------
// Step 5: repeat
// ---------------------------------------------------------------------------

const noop = () => biz("set", async () => ({ status: "patch", value: { n: 2 } }));

test("step 5: the loop repeats until the model answers in plain text", async () => {
    const { model, seen } = fakeModel(picks({ name: "set" }), picks({ name: "set" }), new AIMessage("finished"));
    const out = await generateLangraphProcess(makeToolConfig([noop()]), { model }).invoke({ query: "go" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "finished");
    assert.equal(out.steps, 3);
    assert.equal(seen.inputs.length, 3);
    assert.equal(toolMessages(out.messages).length, 2);
});

test("step 5: a long run is not cut off by LangGraph's default recursion limit", async () => {
    // 10 turns, each with one schema retry: well past LangGraph's default of 25 supersteps.
    const turns = Array.from({ length: 10 }, () => [picks({ name: "nope" }), picks({ name: "set" })]).flat();
    const { model, seen } = fakeModel(...turns, new AIMessage("finished"));
    const out = await generateLangraphProcess(makeToolConfig([noop()], { limits: { maxSteps: 11 } }), { model }).invoke({ query: "go" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "finished");
    assert.equal(out.steps, 11);
    assert.equal(seen.inputs.length, 21);
});

test("step 5: maxSteps halts with step limit", async () => {
    const { model, seen } = fakeModel(picks({ name: "set" }), picks({ name: "set" }), picks({ name: "set" }));
    const out = await generateLangraphProcess(makeToolConfig([noop()], { limits: { maxSteps: 2 } }), { model }).invoke({ query: "go" });
    assert.deepEqual(out.halt, { step: "limit", reason: "Step limit reached (2 of 2)" });
    assert.equal(seen.inputs.length, 2);
    assert.equal(out.response, "");
});

test("step 5: maxTimeMs halts with step limit", async () => {
    const { model } = fakeModel(picks({ name: "set" }));
    const out = await generateLangraphProcess(makeToolConfig([noop()], { limits: { maxTimeMs: 0 } }), { model }).invoke({ query: "go" });
    assert.equal(out.halt?.step, "limit");
    assert.match(out.halt!.reason, /^Time limit reached \(\d+ ms of 0 ms\)$/);
});

test("step 5: maxCost halts with step limit", async () => {
    const { model, seen } = fakeModel(picks({ name: "set" }), picks({ name: "set" }));
    const out = await generateLangraphProcess(makeToolConfig([noop()], { limits: { maxCost: 1 } }), { model, costOf: () => 0.6 })
        .invoke({ query: "go" });
    assert.deepEqual(out.halt, { step: "limit", reason: "Cost limit reached (1.2 of 1)" });
    assert.equal(seen.inputs.length, 2);
});

test("step 5: a limit never discards a final answer", async () => {
    const { model } = fakeModel(new AIMessage("quick answer"));
    const out = await generateLangraphProcess(makeToolConfig([], { limits: { maxSteps: 1, maxTimeMs: 0, maxCost: 0 } }), { model })
        .invoke({ query: "go" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "quick answer");
});

// ---------------------------------------------------------------------------
// Step 6: output guardrail and response
// ---------------------------------------------------------------------------

const withOutput = (output: (response: string, state: S) => Promise<GuardrailVerdict>) =>
    makeToolConfig([], { guardrails: { output } });

test("step 6.1 (output): allow returns the response and sees the session state", async () => {
    let seen: unknown;
    const cfg = withOutput(async (response, state) => ((seen = { response, state }), { verdict: "allow" }));
    const out = await generateLangraphProcess(cfg, { model: answers("Here you go") }).invoke({ query: "go" });
    assert.equal(out.halt, null);
    assert.equal(out.response, "Here you go");
    assert.deepEqual(seen, { response: "Here you go", state: { n: 1 } });
});

test("step 6.1 (output): reject halts and withholds the response", async () => {
    const cfg = withOutput(async () => ({ verdict: "reject", reason: "Contains a card number" }));
    const out = await generateLangraphProcess(cfg, { model: answers("4111 1111") }).invoke({ query: "go" });
    assert.deepEqual(out.halt, { step: "output", reason: "Contains a card number" });
    assert.equal(out.response, "");
});

test("step 6.1 (output): a throwing guardrail halts", async () => {
    const cfg = withOutput(async () => { throw new Error("classifier down"); });
    const out = await generateLangraphProcess(cfg, { model: answers() }).invoke({ query: "go" });
    assert.deepEqual(out.halt, { step: "output", reason: "Guardrail failed: classifier down" });
    assert.equal(out.response, "");
});

test("step 6.1 (output): ask pauses; approval returns the response, refusal halts", async () => {
    for (const [decision, halt, response] of [
        [{ approved: true }, null, "Sure"],
        [{ approved: false, reason: "Too blunt" }, { step: "output", reason: "Too blunt" }, ""],
    ] as const) {
        const { model, seen } = fakeModel(new AIMessage("Sure"));
        const graph = generateLangraphProcess(withOutput(async () => ({ verdict: "ask", reason: "Check tone" })),
            { checkpointer: new MemorySaver(), model });
        const cfg = { configurable: { thread_id: `out-ask-${decision.approved}` } };
        const paused = await graph.invoke({ query: "go" }, cfg);
        assert.deepEqual((paused as any).__interrupt__[0].value, { step: "output", reason: "Check tone", subject: "Sure" });
        const out = await graph.invoke(new Command({ resume: decision }), cfg);
        assert.deepEqual(out.halt, halt);
        assert.equal(out.response, response);
        assert.equal(seen.inputs.length, 1);
    }
});

test("step 6: a halted run skips the output guardrail and returns an empty response", async () => {
    let called = false;
    const cfg = makeToolConfig([], { guardrails: { query: async () => ({ verdict: "reject", reason: "No" }), output: async () => ((called = true), { verdict: "allow" }) } });
    const out = await generateLangraphProcess(cfg, { model: answers() }).invoke({ query: "go" });
    assert.deepEqual(out.halt, { step: "query", reason: "No" });
    assert.equal(out.response, "");
    assert.equal(called, false);
});

// ---------------------------------------------------------------------------
// Runner: run() streams each change of state to the registered listeners.
// ---------------------------------------------------------------------------

const collect = (process: LangraphProcess<{ n: number }>) => {
    const updates: FlowChangeUpdate<{ n: number }>[] = [];
    process.registerStream((u) => updates.push(u));
    return updates;
};

test("Runner: run streams steps and response changes, then resolves", async () => {
    const process = new LangraphProcess(makeConfig(), { model: answers("hello") });
    const updates = collect(process);
    await process.run("hi");

    assert.ok(updates.length > 0);
    assert.ok(updates.every((u) => Object.keys(u).length > 0), "no empty updates");
    assert.ok(updates.some((u) => u.steps?.type === "increment"), "a step is counted");
    const response = updates.map((u) => u.response).filter((r) => r !== undefined).at(-1);
    assert.ok(response, "the response is streamed");
    const text = response.type === "append-string" ? response.appendedString : response.type === "before-after" ? response.after : undefined;
    assert.equal(text, "hello");
    assert.ok(updates.some((u) => u.activeTools?.type === "array-in-out" || u.data !== undefined));
});

test("Runner: every listener receives the same updates", async () => {
    const process = new LangraphProcess(makeConfig(), { model: answers() });
    const a = collect(process);
    const b = collect(process);
    await process.run("hi");
    assert.ok(a.length > 0);
    assert.deepEqual(a, b);
});

test("Runner: a halted run streams the halt", async () => {
    const process = new LangraphProcess(makeConfig(), { model: answers() });
    const updates = collect(process);
    await process.run("   ");
    const halt = updates.find((u) => u.halt)?.halt;
    assert.deepEqual(halt, { type: "before-after", before: undefined, after: { step: "query", reason: "Query is empty" } });
});

test("Runner: runs with a checkpointer get their own thread", async () => {
    const process = new LangraphProcess(makeConfig(), { model: fakeModel(new AIMessage("one"), new AIMessage("two")).model, checkpointer: new MemorySaver() });
    const updates = collect(process);
    await process.run("first");
    const firstCount = updates.length;
    await process.run("second");
    // A fresh thread starts from empty state, so the second run streams its steps again.
    assert.ok(updates.slice(firstCount).some((u) => u.steps !== undefined));
});
