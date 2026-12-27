import { ArcAgent, type AgentHandleOptions } from "./agent.js";
import type { ProcessSpawnOptions, RpcEvent, RpcHandshake, SessionSummary } from "./types.js";
export interface ArcInferenceClientOptions extends ProcessSpawnOptions {
    /** Override the Runtime URL for this worker, including a non-default port. */
    runtimeUrl?: string;
}
export declare class ArcInferenceClient {
    private readonly rpc;
    private readonly shutdownTimeoutMs;
    private closed;
    readonly handshake: RpcHandshake;
    readonly agent: {
        create: (options?: AgentHandleOptions) => Promise<ArcAgent>;
    };
    readonly sessions: {
        list: (options?: {
            limit?: number;
            offset?: number;
        }) => Promise<SessionSummary[]>;
        search: (query: string, options?: {
            limit?: number;
        }) => Promise<SessionSummary[]>;
        get: (sessionId: string) => Promise<unknown>;
        delete: (sessionId: string) => Promise<boolean>;
        rename: (sessionId: string, title: string) => Promise<unknown>;
        export: (sessionId: string) => Promise<string>;
        import: (document: string, sessionId?: string) => Promise<unknown>;
    };
    readonly memory: {
        health: () => Promise<unknown>;
        identity: () => Promise<unknown>;
        curiosity: (limit?: number) => Promise<unknown>;
        buildContext: (query: string, options?: Record<string, unknown>) => Promise<unknown>;
        retrieve: (query: string, options?: Record<string, unknown>) => Promise<unknown>;
        ingest: (drafts: Record<string, unknown>[], options?: Record<string, unknown>) => Promise<unknown>;
        remember: (content: string, fields?: Record<string, unknown>) => Promise<unknown>;
        rememberFact: (subject: string, predicate: string, object: string, fields?: Record<string, unknown>) => Promise<unknown>;
        rememberEpisode: (content: string, fields?: Record<string, unknown>) => Promise<unknown>;
        rememberPreference: (subject: string, preference: string, fields?: Record<string, unknown>) => Promise<unknown>;
        rememberProcedure: (title: string, instructions: string, fields?: Record<string, unknown>) => Promise<unknown>;
        list: (options?: Record<string, unknown>) => Promise<unknown>;
        get: (memoryId: number, options?: Record<string, unknown>) => Promise<unknown>;
        update: (memoryId: number, fields: Record<string, unknown>) => Promise<unknown>;
        archive: (memoryId: number, namespace?: string) => Promise<unknown>;
        forget: (memoryId: number, namespace?: string) => Promise<unknown>;
        stats: (namespace?: string) => Promise<unknown>;
        setPersonaEntry: (category: string, key: string, content: string, options?: Record<string, unknown>) => Promise<unknown>;
        setDirective: (scope: string, key: string, content: string, options?: Record<string, unknown>) => Promise<unknown>;
    };
    readonly runtime: {
        isUp: () => Promise<boolean>;
        status: () => Promise<unknown>;
        capabilities: () => Promise<unknown>;
        version: () => Promise<unknown>;
        memory: () => Promise<unknown>;
        config: () => Promise<import("./types.js").RuntimeConnectionConfig>;
    };
    private constructor();
    static spawn(options?: ArcInferenceClientOptions): Promise<ArcInferenceClient>;
    onEvent(listener: (event: RpcEvent) => void): () => void;
    ping(): Promise<boolean>;
    info(): Promise<Record<string, unknown>>;
    close(): Promise<void>;
    private createAgent;
    private call;
    private static withTimeout;
}
