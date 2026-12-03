import assert from "node:assert/strict";
import { test } from "node:test";
import type { GuardrailVerdict, HumanDecision } from "../model.js";
import type { GuardrailInterrupt } from "./guardrail.js";
import { handleQuery } from "./query.js";

const noAsk = () => {
    throw new Error("ask should not be called");
};
const withGuard = (query: (q: string) => Promise<GuardrailVerdict>) => ({ guardrails: { query } });

test("handleQuery accepts a non-empty query when there is no guardrail", async () => {
    assert.equal(await handleQuery({}, "hello", noAsk), null);
    assert.equal(await handleQuery({ guardrails: {} }, "  hello  ", noAsk), null);
});

test("handleQuery halts on an empty or blank query", async () => {
    const empty = { step: "query", reason: "Query is empty" };
    assert.deepEqual(await handleQuery({}, "", noAsk), empty);
    assert.deepEqual(await handleQuery({}, "  \n\t ", noAsk), empty);
});

test("handleQuery does not run the guardrail on an empty query", async () => {
    const config = withGuard(async () => {
        throw new Error("guard should not run");
    });
    assert.deepEqual(await handleQuery(config, " ", noAsk), { step: "query", reason: "Query is empty" });
});

test("handleQuery passes the trimmed query to the guardrail", async () => {
    let seen: string | undefined;
    const config = withGuard(async (q) => {
        seen = q;
        return { verdict: "allow" };
    });
    assert.equal(await handleQuery(config, "  hello  ", noAsk), null);
    assert.equal(seen, "hello");
});

test("handleQuery halts when the guardrail rejects", async () => {
    const config = withGuard(async () => ({ verdict: "reject", reason: "Off topic" }));
    assert.deepEqual(await handleQuery(config, "hello", noAsk), { step: "query", reason: "Off topic" });
});

test("handleQuery asks a human when the guardrail says ask", async () => {
    const config = withGuard(async () => ({ verdict: "ask", reason: "Sensitive" }));
    let asked: GuardrailInterrupt | undefined;
    const ask = (p: GuardrailInterrupt): HumanDecision => {
        asked = p;
        return { approved: true };
    };
    assert.equal(await handleQuery(config, " hello ", ask), null);
    assert.deepEqual(asked, { step: "query", reason: "Sensitive", subject: "hello" });
    assert.deepEqual(await handleQuery(config, "hello", () => ({ approved: false })), {
        step: "query",
        reason: "Not approved: Sensitive",
    });
});
