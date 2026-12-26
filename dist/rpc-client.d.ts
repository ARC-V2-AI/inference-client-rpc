import { type ChildProcess } from "node:child_process";
import type { JsonObject, RpcEvent, RpcToolContext } from "./types.js";
export type HostToolHandler = (arguments_: Record<string, unknown>, context: RpcToolContext) => unknown | Promise<unknown>;
export declare class StdioRpcClient {
    private readonly child;
    private readonly lines;
    private readonly pending;
    private readonly eventListeners;
    private readonly requestEventQueues;
    private readonly hostTools;
    private readonly activeHostCalls;
    private nextId;
    private closed;
    private exitResult;
    private readonly exitPromise;
    constructor(child: ChildProcess);
    static spawn(options: {
        command: string;
        args: string[];
        cwd?: string;
        env?: NodeJS.ProcessEnv;
    }): StdioRpcClient;
    registerHostTool(agentId: string, name: string, handler: HostToolHandler): void;
    unregisterAgentTools(agentId: string): void;
    onEvent(listener: (event: RpcEvent) => void): () => void;
    request<T = unknown>(method: string, params?: JsonObject): Promise<T>;
    stream<T = unknown>(method: string, params: JsonObject): AsyncGenerator<RpcEvent, T | undefined, void>;
    closeStdin(): Promise<void>;
    waitForExit(timeoutMs?: number): Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
    }>;
    kill(signal?: NodeJS.Signals): void;
    get isClosed(): boolean;
    private makeId;
    private requestWithId;
    private handleLine;
    private handleHostRequest;
    private write;
}
