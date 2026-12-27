import { spawn, type ChildProcess } from "node:child_process";
import {
  createInterface,
  type Interface as ReadLineInterface,
} from "node:readline";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { AsyncQueue } from "./async-queue.js";
import { RpcError, RpcProcessError, RpcProtocolError } from "./errors.js";
import type {
  JsonObject,
  RpcEvent,
  RpcResponse,
  RpcToolContext,
} from "./types.js";

export type HostToolHandler = (
  arguments_: Record<string, unknown>,
  context: RpcToolContext,
) => unknown | Promise<unknown>;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

interface HostToolRecord {
  handler: HostToolHandler;
}

export class StdioRpcClient {
  private readonly child: ChildProcess;
  private readonly lines: ReadLineInterface;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly eventListeners = new Set<(event: RpcEvent) => void>();
  private readonly requestEventQueues = new Map<
    string,
    Set<AsyncQueue<RpcEvent>>
  >();
  private readonly hostTools = new Map<string, HostToolRecord>();
  private readonly activeHostCalls = new Map<string, AbortController>();
  private nextId = 0;
  private closed = false;
  private exitResult: {
    code: number | null;
    signal: NodeJS.Signals | null;
  } | null = null;
  private readonly exitPromise: Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>;

  constructor(child: ChildProcess) {
    this.child = child;
    if (!child.stdin || !child.stdout) {
      throw new RpcProcessError(
        "RPC child process must expose stdin and stdout pipes",
      );
    }
    this.lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    this.lines.on("line", (line) => this.handleLine(line));
    this.exitPromise = new Promise((resolve) => {
      child.once("exit", (code, signal) => {
        this.exitResult = { code, signal };
        this.closed = true;
        this.lines.close();
        const error = new RpcProcessError("RPC worker exited", code, signal);
        for (const request of this.pending.values()) request.reject(error);
        this.pending.clear();
        for (const controller of this.activeHostCalls.values())
          controller.abort();
        this.activeHostCalls.clear();
        for (const queues of this.requestEventQueues.values()) {
          for (const queue of queues) queue.fail(error);
        }
        this.requestEventQueues.clear();
        resolve({ code, signal });
      });
      child.once("error", (error) => {
        this.closed = true;
        for (const request of this.pending.values()) request.reject(error);
        this.pending.clear();
        resolve({ code: null, signal: null });
      });
    });
  }

  static spawn(options: {
    command: string;
    args: string[];
    cwd?: string;
    env?: NodeJS.ProcessEnv;
  }): StdioRpcClient {
    const child = spawn(options.command, options.args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    return new StdioRpcClient(child);
  }

  registerHostTool(
    agentId: string,
    name: string,
    handler: HostToolHandler,
  ): void {
    this.hostTools.set(`${agentId}:${name}`, { handler });
  }

  unregisterAgentTools(agentId: string): void {
    for (const key of this.hostTools.keys()) {
      if (key.startsWith(`${agentId}:`)) this.hostTools.delete(key);
    }
  }

  onEvent(listener: (event: RpcEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  async request<T = unknown>(
    method: string,
    params: JsonObject = {},
  ): Promise<T> {
    const id = this.makeId();
    return await this.requestWithId<T>(id, method, params);
  }

  async *stream<T = unknown>(
    method: string,
    params: JsonObject,
  ): AsyncGenerator<RpcEvent, T | undefined, void> {
    const id = this.makeId();
    const queue = new AsyncQueue<RpcEvent>();
    const queues =
      this.requestEventQueues.get(id) ?? new Set<AsyncQueue<RpcEvent>>();
    queues.add(queue);
    this.requestEventQueues.set(id, queues);

    let completed = false;
    const response = this.requestWithId<T>(id, method, params);
    response.then(
      () => {
        completed = true;
        queue.close();
      },
      (error: unknown) => {
        completed = true;
        queue.fail(error);
      },
    );

    try {
      for await (const event of queue) yield event;
      return await response;
    } finally {
      const current = this.requestEventQueues.get(id);
      current?.delete(queue);
      if (current?.size === 0) this.requestEventQueues.delete(id);
      if (!completed && typeof params.agent_id === "string") {
        void this.request("agent.cancel", { agent_id: params.agent_id }).catch(
          () => undefined,
        );
      } else if (!completed && method === "audio.stream") {
        void this.request("audio.cancel", { stream_id: id }).catch(
          () => undefined,
        );
      }
    }
  }

  async closeStdin(): Promise<void> {
    if (this.child.stdin && !this.child.stdin.destroyed) this.child.stdin.end();
  }

  async waitForExit(
    timeoutMs = 5_000,
  ): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
    if (this.exitResult) return this.exitResult;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const result = await Promise.race([this.exitPromise, timeout]);
    if (timer) clearTimeout(timer);
    if (result === null)
      throw new RpcProcessError(
        `RPC worker did not exit within ${timeoutMs}ms`,
      );
    return result;
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): void {
    if (!this.exitResult) this.child.kill(signal);
  }

  get isClosed(): boolean {
    return this.closed;
  }

  private makeId(): string {
    this.nextId += 1;
    return `${this.nextId}-${randomUUID()}`;
  }

  private async requestWithId<T>(
    id: string,
    method: string,
    params: JsonObject,
  ): Promise<T> {
    if (this.closed) throw new RpcProcessError("RPC worker is not running");
    const promise = new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    try {
      const frame =
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
      const stdin = this.child.stdin;
      if (!stdin || stdin.destroyed || !stdin.writable) {
        throw new RpcProcessError("RPC worker stdin is not writable");
      }
      if (!stdin.write(frame)) await once(stdin, "drain");
    } catch (error) {
      this.pending.delete(id);
      throw error;
    }
    return (await promise) as T;
  }

  private handleLine(line: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new RpcProtocolError(
          "RPC worker emitted a non-object JSON frame",
        );
      }
      message = parsed as Record<string, unknown>;
    } catch (error) {
      const failure =
        error instanceof Error ? error : new RpcProtocolError(String(error));
      for (const request of this.pending.values()) request.reject(failure);
      this.pending.clear();
      return;
    }

    if (message.jsonrpc !== "2.0") return;
    if (
      typeof message.method === "string" &&
      message.method === "host.tool.cancel"
    ) {
      const params = message.params;
      if (params && typeof params === "object" && !Array.isArray(params)) {
        const callbackId = String(
          (params as Record<string, unknown>).request_id ?? "",
        );
        this.activeHostCalls.get(callbackId)?.abort();
      }
      return;
    }
    if (typeof message.method === "string" && message.id !== undefined) {
      void this.handleHostRequest(message);
      return;
    }
    if (typeof message.method === "string" && message.method === "rpc.event") {
      const params = message.params;
      if (!params || typeof params !== "object" || Array.isArray(params))
        return;
      const event = params as RpcEvent & { request_id?: string | null };
      const requestId =
        typeof event.request_id === "string" ? event.request_id : null;
      if (requestId) {
        for (const queue of this.requestEventQueues.get(requestId) ?? [])
          queue.push(event);
      }
      for (const listener of this.eventListeners) {
        try {
          listener(event);
        } catch {
          /* UI listeners must not break RPC. */
        }
      }
      return;
    }

    if (
      (typeof message.id === "string" || typeof message.id === "number") &&
      ("result" in message || "error" in message)
    ) {
      const id = String(message.id);
      const pending = this.pending.get(id);
      if (!pending) return;
      this.pending.delete(id);
      const response = message as unknown as RpcResponse;
      if (response.error) {
        pending.reject(
          new RpcError(
            response.error.code,
            response.error.message,
            response.error.data,
          ),
        );
      } else {
        pending.resolve(response.result);
      }
    }
  }

  private async handleHostRequest(
    message: Record<string, unknown>,
  ): Promise<void> {
    const id = message.id;
    const method = message.method;
    const params = message.params;
    try {
      if (method !== "host.tool.execute")
        throw new RpcError(-32601, `Unknown host method: ${String(method)}`);
      if (!params || typeof params !== "object" || Array.isArray(params)) {
        throw new RpcError(-32602, "Host tool params must be an object");
      }
      const values = params as Record<string, unknown>;
      const agentId = String(values.agent_id ?? "");
      const name = String(values.name ?? "");
      const record = this.hostTools.get(`${agentId}:${name}`);
      if (!record)
        throw new RpcError(
          -32601,
          `No TypeScript handler registered for tool '${name}'`,
        );
      const arguments_ = values.arguments;
      if (
        !arguments_ ||
        typeof arguments_ !== "object" ||
        Array.isArray(arguments_)
      ) {
        throw new RpcError(-32602, "Tool arguments must be an object");
      }
      const controller = new AbortController();
      const callbackId = String(id);
      this.activeHostCalls.set(callbackId, controller);
      try {
        const result = await record.handler(
          arguments_ as Record<string, unknown>,
          {
            agentId,
            signal: controller.signal,
          },
        );
        await this.write({ jsonrpc: "2.0", id, result: result ?? null });
      } finally {
        this.activeHostCalls.delete(callbackId);
      }
    } catch (error) {
      const rpcError =
        error instanceof RpcError
          ? error
          : new RpcError(
              -32010,
              error instanceof Error ? error.message : String(error),
            );
      await this.write({
        jsonrpc: "2.0",
        id,
        error: {
          code: rpcError.code,
          message: rpcError.message,
          data: rpcError.data,
        },
      });
    }
  }

  private async write(message: Record<string, unknown>): Promise<void> {
    const stdin = this.child.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable)
      throw new RpcProcessError("RPC worker stdin is not writable");
    const frame = JSON.stringify(message) + "\n";
    if (!stdin.write(frame)) await once(stdin, "drain");
  }
}
