import assert from "node:assert/strict";
import { test } from "node:test";
import type { GuardrailVerdict, HumanDecision } from "../model.js";
import { type GuardrailInterrupt, runGuardrail } from "./guardrail.js";

const verdict = (v: GuardrailVerdict) => async () => v;
const noAsk = () => {
    throw new Error("ask should not be called");
};

test("runGuardrail allows when there is no guardrail", async () => {
    assert.equal(await runGuardrail("query", "hi", undefined, noAsk), null);
});

test("runGuardrail allows on an allow verdict", async () => {
    assert.equal(await runGuardrail("query", "hi", verdict({ verdict: "allow" }), noAsk), null);
});

test("runGuardrail halts on a reject verdict", async () => {
    assert.deepEqual(await runGuardrail("output", "x", verdict({ verdict: "reject", reason: "Unsafe" }), noAsk), {
        step: "output",
        reason: "Unsafe",
    });
});

test("runGuardrail fails closed when the guardrail throws", async () => {
    const check = async (): Promise<GuardrailVerdict> => {
        throw new Error("boom");
    };
    assert.deepEqual(await runGuardrail("hat", ["cashier"], check, noAsk), {
        step: "hat",
        reason: "Guardrail failed: boom",
    });
});

test("runGuardrail asks a human and carries on when approved", async () => {
    let asked: GuardrailInterrupt | undefined;
    const ask = (p: GuardrailInterrupt): HumanDecision => {
        asked = p;
        return { approved: true };
    };
    const halt = await runGuardrail("preInvocation", { name: "pay" }, verdict({ verdict: "ask", reason: "Confirm" }), ask);
    assert.equal(halt, null);
    assert.deepEqual(asked, { step: "preInvocation", reason: "Confirm", subject: { name: "pay" } });
});

test("runGuardrail halts when the human refuses", async () => {
    const check = verdict({ verdict: "ask", reason: "Confirm" });
    assert.deepEqual(await runGuardrail("preInvocation", null, check, async () => ({ approved: false, reason: "No" })), {
        step: "preInvocation",
        reason: "No",
    });
    assert.deepEqual(await runGuardrail("preInvocation", null, check, () => ({ approved: false })), {
        step: "preInvocation",
        reason: "Not approved: Confirm",
    });
    assert.deepEqual(await runGuardrail("preInvocation", null, check, () => undefined), {
        step: "preInvocation",
        reason: "Not approved: Confirm",
    });
});

test("runGuardrail lets an error from ask through (how interrupt pauses a run)", async () => {
    const pause = () => {
        throw new Error("paused");
    };
    await assert.rejects(runGuardrail("output", "x", verdict({ verdict: "ask", reason: "Check" }), pause), /paused/);
});

test("runGuardrail halts on an unknown verdict", async () => {
    const check = verdict({ verdict: "maybe" } as unknown as GuardrailVerdict);
    assert.deepEqual(await runGuardrail("output", "x", check, noAsk), {
        step: "output",
        reason: 'Unknown guardrail verdict: {"verdict":"maybe"}',
    });
});
