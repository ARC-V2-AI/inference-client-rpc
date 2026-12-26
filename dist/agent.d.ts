import type { StdioRpcClient } from "./rpc-client.js";
import type { AgentCallOptions, AgentCompactionResult, AgentCreateOptions, AgentCreateResult, AgentInfo, AgentMessage, AgentResult, RpcEvent, RpcToolDefinition } from "./types.js";
export interface AgentHandleOptions extends AgentCreateOptions {
    tools?: RpcToolDefinition[];
}
export declare class ArcAgent {
    readonly id: string;
    readonly registeredTools: string[];
    private toolSurface;
    get availableTools(): string[];
    readonly memoryEnabled: boolean;
    readonly notesEnabled: boolean;
    private readonly rpc;
    private closed;
    readonly notes: {
        add: (content: string, options?: {
            tags?: string[];
            priority?: number;
        }) => Promise<unknown>;
        update: (noteId: string, fields?: {
            content?: string;
            tags?: string[];
            priority?: number;
        }) => Promise<unknown>;
        get: (noteId: string) => Promise<unknown>;
        search: (query?: string, options?: {
            tags?: string[];
            limit?: number;
        }) => Promise<unknown>;
        clear: (noteId?: string) => Promise<number>;
    };
    readonly context: {
        create: () => Promise<{
            context_id: string;
            client_id: string;
            session_id: string | null;
        }>;
        status: () => Promise<unknown>;
        suspend: () => Promise<unknown>;
        resume: () => Promise<unknown>;
        release: () => Promise<unknown>;
    };
    constructor(rpc: StdioRpcClient, result: AgentCreateResult);
    info(): Promise<AgentInfo>;
    messages(): Promise<AgentMessage[]>;
    compact(options?: {
        summary?: Record<string, unknown>;
        keep_recent_turns?: number;
        max_summary_tokens?: number;
        request_overrides?: Record<string, unknown>;
    }): Promise<AgentCompactionResult>;
    addAttachmentReference(reference: import("./types.js").JsonObject): Promise<void>;
    chat(prompt: string, options?: AgentCallOptions): Promise<AgentResult>;
    stream(prompt: string, options?: AgentCallOptions): AsyncGenerator<RpcEvent, AgentResult | undefined, void>;
    streamWithResult(prompt: string, options?: AgentCallOptions): {
        events: AsyncIterable<RpcEvent>;
        result: Promise<AgentResult | undefined>;
    };
    private eventsFromRpc;
    runPython(prompt: string, options?: {
        max_steps?: number;
        max_program_iterations?: number;
        timeout_s?: number;
        trace?: boolean;
    }): Promise<unknown>;
    runSubagent(prompt: string, options?: {
        instructions?: string;
        tool_names?: string[];
        [key: string]: unknown;
    }): Promise<unknown>;
    cancel(): Promise<boolean>;
    save(options?: {
        sessionId?: string;
        title?: string;
    }): Promise<unknown>;
    openSession(sessionId: string): Promise<void>;
    getState(): Promise<Record<string, unknown>>;
    restoreState(state: Record<string, unknown>): Promise<void>;
    listTools(): Promise<{
        registered: string[];
        available: string[];
    }>;
    setAvailableTools(names: string[]): Promise<string[]>;
    reset(): Promise<void>;
    close(): Promise<void>;
    private request;
    private assertOpen;
}
