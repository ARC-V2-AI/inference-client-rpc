import { describe, expect, it } from "bun:test";
import { AsyncQueue } from "../src/async-queue.js";

describe("AsyncQueue", () => {
  it("preserves queued values before closing", async () => {
    const queue = new AsyncQueue<number>();
    queue.push(1);
    queue.push(2);
    queue.close();
    const values: number[] = [];
    for await (const value of queue) values.push(value);
    expect(values).toEqual([1, 2]);
  });

  it("delivers values to a waiting reader", async () => {
    const queue = new AsyncQueue<string>();
    const next = queue.next();
    queue.push("event");
    expect(await next).toEqual({ value: "event", done: false });
    queue.close();
    expect(await queue.next()).toEqual({ value: undefined, done: true });
  });

  it("propagates a stream failure", async () => {
    const queue = new AsyncQueue<string>();
    queue.fail(new Error("failed"));
    await expect(queue.next()).rejects.toThrow("failed");
  });
});
