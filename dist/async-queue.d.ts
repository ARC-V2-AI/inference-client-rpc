export declare class AsyncQueue<T> implements AsyncIterable<T> {
    private readonly values;
    private readonly readers;
    private ended;
    private failure;
    push(value: T): void;
    close(): void;
    fail(error: unknown): void;
    next(): Promise<IteratorResult<T>>;
    [Symbol.asyncIterator](): AsyncIterator<T>;
}
