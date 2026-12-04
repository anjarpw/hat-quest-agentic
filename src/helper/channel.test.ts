import assert from "node:assert/strict";
import { test } from "node:test";
import { Channel } from "./channel.js";

const drain = async <T>(ch: Channel<T>) => {
    const out: T[] = [];
    for await (const v of ch) out.push(v);
    return out;
};

test("channel: buffered values are received in order, then the end", async () => {
    const ch = new Channel<number>();
    ch.send(1);
    ch.send(2);
    ch.close();
    assert.deepEqual(await drain(ch), [1, 2]);
});

test("channel: a waiting receiver gets the next value sent", async () => {
    const ch = new Channel<string>();
    const received = drain(ch);
    ch.send("a");
    await Promise.resolve();
    ch.send("b");
    ch.close();
    assert.deepEqual(await received, ["a", "b"]);
});

test("channel: sending on a closed channel throws; closing twice is a no-op", () => {
    const ch = new Channel<number>();
    ch.close();
    ch.close();
    assert.throws(() => ch.send(1), /closed channel/);
});

test("channel: fail delivers the buffer, then rejects", async () => {
    const ch = new Channel<number>();
    ch.send(1);
    ch.fail(new Error("boom"));
    assert.deepEqual(await ch.receive(), { value: 1, done: false });
    await assert.rejects(ch.receive(), /boom/);
});

test("channel: fail rejects a waiting receiver", async () => {
    const ch = new Channel<number>();
    const waiting = ch.receive();
    ch.fail(new Error("boom"));
    await assert.rejects(waiting, /boom/);
});
