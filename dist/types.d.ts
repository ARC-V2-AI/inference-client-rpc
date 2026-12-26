export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | {
    [key: string]: JsonValue;
};
export type JsonObject = {
    [key: string]: JsonValue;
};
export interface JsonSchema {
    type?: string;
    description?: string;
    properties?: Record<string, JsonSchema>;
    required?: string[];
    items?: JsonSchema;
    enum?: JsonPrimitive[];
    additionalProperties?: boolean | JsonSchema;
    [key: string]: unknown;
}
export interface RpcRequest {
    jsonrpc: "2.0";
    id: string;
    method: string;
    params: JsonObject;
}
export interface RpcResponse<T = unknown> {
    jsonrpc: "2.0";
    id: string | number;
    result?: T;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}
export interface RpcEvent {
    request_id?: string | null;
    agent_id?: string;
    sequence?: number;
    kind: "stream" | "agent" | string;
    event: Record<string, unknown>;
}
export interface RpcToolContext {
    agentId: string;
    signal?: AbortSignal;
}
export interface RpcToolDefinition {
    name: string;
    description: string;
    parameters: JsonSchema;
    execute: (arguments_: Record<string, unknown>, context: RpcToolContext) => unknown | Promise<unknown>;
}
export interface AgentCreateOptions {
    instructions?: string;
    system_prompt?: string;
    max_iterations?: number;
    tool_choice?: string;
    max_output_tokens?: number;
    max_tool_call_tokens?: number;
    subagent_context_limit?: number;
    subagent_max_tool_call_tokens?: number;
    temperature?: number;
    top_p?: number;
    top_k?: number;
    min_p?: number;
    context_limit?: number;
    context_overflow?: "reject" | "truncate";
    reasoning_effort?: string;
    tool_error_mode?: "message" | "raise";
    title?: string;
    memory?: boolean;
    memory_namespace?: string;
    memory_limit?: number;
    memory_max_chars?: number;
    enable_notes?: boolean;
    notes_reminder_interval?: number;
    session_id?: string;
    compaction_enabled?: boolean;
    compaction_threshold?: number;
    compaction_recent_turns?: number;
    compaction_summary_tokens?: number;
}
export interface RpcHandshake {
    protocol: string;
    protocol_version: string;
    sdk_version: string;
    capabilities: string[];
}
export interface AgentCreateResult {
    agent_id: string;
    session_id: string | null;
    registered_tools: string[];
    available_tools: string[];
    memory_enabled: boolean;
    notes_enabled: boolean;
}
export interface AgentCallOptions {
    trace?: boolean;
    [key: string]: unknown;
}
export interface ProcessSpawnOptions {
    command?: string;
    args?: string[];
    cwd?: string;
    env?: Record<string, string | undefined>;
    startupTimeoutMs?: number;
    shutdownTimeoutMs?: number;
}
export interface SessionSummary {
    id: string;
    title: string;
    created_at: string;
    updated_at: string;
    schema_version: number;
}
export interface AgentInfo {
    agent_id: string;
    session_id: string | null;
    title: string | null;
    warning: string | null;
    memory_enabled: boolean;
    registered_tools: string[];
    available_tools: string[];
    message_count: number;
    last_request_id: string | null;
}
export interface AgentMessage {
    role: string;
    content?: unknown;
    [key: string]: unknown;
}
export interface AgentCompactionResult {
    compacted: boolean;
    strategy?: string;
    reason?: string;
    archived_messages?: number;
    retained_messages?: number;
    [key: string]: unknown;
}
export interface AgentResult {
    text: string;
    reasoning?: string;
    response?: Record<string, unknown>;
    trace?: Record<string, unknown> | null;
    [key: string]: unknown;
}
