/**
 * An unbounded channel, like a Go channel with an infinite buffer: `send` never blocks,
 * receivers wait for the next value, and iteration ends once the channel is closed and drained.
 */
export class Channel<T> implements AsyncIterable<T> {
    private readonly buffer: T[] = [];
    private readonly waiting: Array<(r: IteratorResult<T>) => void> = [];
    private closed = false;
    private failure: { error: unknown } | null = null;
    private readonly failed: Array<(err: unknown) => void> = [];

    /** Queues a value, or hands it straight to a waiting receiver. Sending on a closed channel throws. */
    send(value: T): void {
        if (this.closed) throw new Error("send on closed channel");
        const receiver = this.waiting.shift();
        if (receiver) {
            this.failed.shift();
            receiver({ value, done: false });
        } else {
            this.buffer.push(value);
        }
    }

    /** No more values: receivers get what is buffered, then the end. Closing twice is a no-op. */
    close(): void {
        if (this.closed) return;
        this.closed = true;
        this.failed.length = 0;
        for (const receiver of this.waiting.splice(0)) receiver({ value: undefined, done: true });
    }

    /** Closes the channel with an error: receivers get what is buffered, then the error is thrown. */
    fail(error: unknown): void {
        if (this.closed) return;
        this.closed = true;
        this.failure = { error };
        this.waiting.length = 0;
        for (const reject of this.failed.splice(0)) reject(error);
    }

    /** The next value, or `done` once the channel is closed and drained. */
    receive(): Promise<IteratorResult<T>> {
        if (this.buffer.length) return Promise.resolve({ value: this.buffer.shift()!, done: false });
        if (this.failure) return Promise.reject(this.failure.error);
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve, reject) => {
            this.waiting.push(resolve);
            this.failed.push(reject);
        });
    }

    [Symbol.asyncIterator](): AsyncIterator<T> {
        return { next: () => this.receive() };
    }
}
