import type { StdioRpcClient } from "./rpc-client.js";
import type { AgentCallOptions, AgentCapabilityName, AgentCapabilitySelection, AgentCapabilitiesState, AgentCompactionResult, AgentCreateOptions, AgentCreateResult, AgentInfo, AgentMessage, AgentResult, FileListResult, FileReadResult, FileWriteResult, PythonPackageResult, SandboxProcessInfo, SandboxProcessOutput, SandboxProcessStatus, SandboxRunResult, SandboxStatus, RpcEvent, RpcToolDefinition } from "./types.js";
export interface AgentHandleOptions extends AgentCreateOptions {
    tools?: RpcToolDefinition[];
}
export declare class ArcAgent {
    readonly id: string;
    readonly registeredTools: string[];
    private toolSurface;
    get availableTools(): string[];
    memoryEnabled: boolean;
    notesEnabled: boolean;
    private capabilitySnapshot?;
    /** List and dynamically change native SDK capabilities without recreating this Agent. */
    readonly capabilities: {
        list: () => Promise<AgentCapabilitiesState>;
        enable: (selection: AgentCapabilitySelection) => Promise<AgentCapabilitiesState>;
        disable: (selection: AgentCapabilitySelection) => Promise<AgentCapabilitiesState>;
        set: (names: readonly AgentCapabilityName[]) => Promise<AgentCapabilitiesState>;
    };
    /** Direct SDK File API access, gated by the Agent's `files` capability. */
    readonly files: {
        read: (path: string, options?: {
            profile?: "agent" | "document" | "code";
            query?: string;
        }) => Promise<FileReadResult>;
        write: (path: string, content: string, options?: {
            createParents?: boolean;
        }) => Promise<FileWriteResult>;
        list: (options?: {
            pattern?: string;
            limit?: number;
        }) => Promise<FileListResult>;
    };
    /** Direct access to the SDK's fail-closed Linux Bubblewrap sandbox. */
    readonly sandbox: {
        status: () => Promise<SandboxStatus>;
        run: (command: string | string[], options?: {
            cwd?: string;
            timeoutS?: number;
            env?: Record<string, string>;
        }) => Promise<SandboxRunResult>;
        startProcess: (command: string | string[], options?: {
            cwd?: string;
            env?: Record<string, string>;
        }) => Promise<SandboxProcessInfo>;
        processStatus: (processId: string) => Promise<SandboxProcessStatus>;
        processOutput: (processId: string) => Promise<SandboxProcessOutput>;
        stopProcess: (processId: string, options?: {
            graceS?: number;
        }) => Promise<SandboxProcessStatus>;
    };
    /** Python packages installed in the workspace-persistent sandbox venv. */
    readonly packages: {
        install: (packageSpec: string, options?: {
            upgrade?: boolean;
        }) => Promise<PythonPackageResult>;
        list: () => Promise<PythonPackageResult>;
        uninstall: (packageName: string) => Promise<PythonPackageResult>;
        clearCache: () => Promise<Record<string, unknown>>;
        resetEnvironment: () => Promise<Record<string, unknown>>;
    };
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
    /** Last known server-side capability state returned by create/list/toggle operations. */
    get capabilityState(): AgentCapabilitiesState | undefined;
    private capabilityNames;
    private applyCapabilityState;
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
