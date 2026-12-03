import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentConfig, GuardrailVerdict, HumanDecision } from "../model.js";
import type { GuardrailInterrupt } from "./guardrail.js";
import { ensureHats } from "./hat.js";

type S = { user: string };
const state: S = { user: "ann" };
const hats = { cashier: {}, cook: {} } as unknown as AgentConfig<S>["hats"];
const noAsk = () => {
    throw new Error("ask should not be called");
};
const withGuard = (hat: (h: string[], s: Readonly<S>) => Promise<GuardrailVerdict>) => ({ hats, guardrails: { hat } });

test("ensureHats keeps the current hats when no change is requested", async () => {
    const config = withGuard(async () => {
        throw new Error("guard should not run");
    });
    assert.deepEqual(await ensureHats(config, state, ["cashier"], null, noAsk), { validHats: ["cashier"], halt: null });
});

test("ensureHats accepts known hats and drops duplicates", async () => {
    assert.deepEqual(await ensureHats({ hats }, state, ["cashier"], ["cook", "cashier", "cook"], noAsk), {
        validHats: ["cook", "cashier"],
        halt: null,
    });
});

test("ensureHats halts on an empty or malformed request, keeping the current hats", async () => {
    const halt = { step: "hat", reason: "No hats requested" };
    assert.deepEqual(await ensureHats({ hats }, state, ["cashier"], [], noAsk), { validHats: ["cashier"], halt });
    assert.deepEqual(await ensureHats({ hats }, state, ["cashier"], "cook" as unknown as string[], noAsk), {
        validHats: ["cashier"],
        halt,
    });
});

test("ensureHats halts on unknown hats", async () => {
    assert.deepEqual(await ensureHats({ hats }, state, ["cashier"], ["cook", "pilot", "toString"], noAsk), {
        validHats: ["cashier"],
        halt: { step: "hat", reason: "Unknown hat(s): pilot, toString" },
    });
});

test("ensureHats passes the new hats and the state to the guardrail", async () => {
    let seen: unknown;
    const config = withGuard(async (h, s) => {
        seen = [h, s];
        return { verdict: "allow" };
    });
    assert.deepEqual(await ensureHats(config, state, [], ["cook", "cook"], noAsk), { validHats: ["cook"], halt: null });
    assert.deepEqual(seen, [["cook"], state]);
});

test("ensureHats halts when the guardrail rejects", async () => {
    const config = withGuard(async () => ({ verdict: "reject", reason: "Not on shift" }));
    assert.deepEqual(await ensureHats(config, state, ["cashier"], ["cook"], noAsk), {
        validHats: ["cashier"],
        halt: { step: "hat", reason: "Not on shift" },
    });
});

test("ensureHats asks a human when the guardrail says ask", async () => {
    const config = withGuard(async () => ({ verdict: "ask", reason: "Switch to cook?" }));
    let asked: GuardrailInterrupt | undefined;
    const approve = (p: GuardrailInterrupt): HumanDecision => {
        asked = p;
        return { approved: true };
    };
    assert.deepEqual(await ensureHats(config, state, ["cashier"], ["cook"], approve), { validHats: ["cook"], halt: null });
    assert.deepEqual(asked, { step: "hat", reason: "Switch to cook?", subject: ["cook"] });
    assert.deepEqual(await ensureHats(config, state, ["cashier"], ["cook"], () => ({ approved: false })), {
        validHats: ["cashier"],
        halt: { step: "hat", reason: "Not approved: Switch to cook?" },
    });
});
