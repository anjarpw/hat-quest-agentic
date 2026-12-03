import assert from "node:assert/strict";
import { test } from "node:test";
import { checkLimits } from "./limits.js";

const usage = { steps: 2, elapsedMs: 500, cost: 1.5 };

test("checkLimits carries on with no limits, or limits not yet reached", () => {
    assert.equal(checkLimits(undefined, usage), null);
    assert.equal(checkLimits({ maxSteps: 3, maxTimeMs: 1000, maxCost: 2 }, usage), null);
});

test("checkLimits halts on the first limit reached: steps, then time, then cost", () => {
    assert.deepEqual(checkLimits({ maxSteps: 2, maxTimeMs: 500, maxCost: 1 }, usage), {
        step: "limit", reason: "Step limit reached (2 of 2)",
    });
    assert.deepEqual(checkLimits({ maxTimeMs: 500, maxCost: 1 }, usage), {
        step: "limit", reason: "Time limit reached (500 ms of 500 ms)",
    });
    assert.deepEqual(checkLimits({ maxCost: 1.5 }, usage), {
        step: "limit", reason: "Cost limit reached (1.5 of 1.5)",
    });
});
