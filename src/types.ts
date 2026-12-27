export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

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
  execute: (
    arguments_: Record<string, unknown>,
    context: RpcToolContext,
  ) => unknown | Promise<unknown>;
}

export type AgentCapabilityName =
  | "notes"
  | "memory"
  | "files"
  | "sandbox"
  | "python_packages";
export type AgentCapabilitySelection =
  | AgentCapabilityName
  | readonly AgentCapabilityName[];

export interface AgentWorkspaceOptions {
  /** Existing directory on the Python worker host. All workspace paths are relative to this root. */
  root: string;
  /** Share the host network namespace with sandboxed commands. Disabled by default. */
  share_network?: boolean;
  /** Maximum input file size for the SDK File API, in bytes (maximum 20 MiB). */
  file_max_bytes?: number;
}

export interface AgentCapabilityStatus {
  enabled: boolean;
  tools: string[];
  requires_workspace: boolean;
  configured: boolean;
}

export interface AgentCapabilitiesState {
  workspace: {
    root: string | null;
    share_network: boolean;
    configured: boolean;
  };
  capabilities: Record<AgentCapabilityName, AgentCapabilityStatus>;
  registered_tools: string[];
  available_tools: string[];
}

export interface FileReadResult {
  path: string;
  filename: string;
  mime_type: string;
  detected_kind: string;
  text: string;
  text_truncated: boolean;
  source_sha256: string;
  source_size_bytes: number;
  supported: boolean;
  partial: boolean;
  warnings: string[];
  metadata: Record<string, unknown>;
  request_id: string;
}

export interface FileWriteResult {
  path: string;
  bytes_written: number;
  created: boolean;
}

export interface FileListResult {
  files: string[];
  count: number;
  truncated: boolean;
}

export interface SandboxStatus {
  available: boolean;
  backend: string;
  workspace: string;
  network: string;
  active_processes: number;
  limits: Record<string, number>;
  package_environment?: Record<string, unknown>;
}

export interface SandboxRunResult {
  command: string | string[];
  returncode: number;
  stdout: string;
  stderr: string;
  duration_s: number;
  timed_out: boolean;
  ok: boolean;
}

export interface SandboxProcessInfo {
  process_id: string;
  pid: number;
  command: string | string[];
  started_at: number;
}

export interface SandboxProcessStatus {
  process_id: string;
  pid: number;
  command: string | string[];
  running: boolean;
  returncode: number | null;
  duration_s: number;
}

export interface SandboxProcessOutput {
  stdout: string;
  stderr: string;
}

export interface PythonPackageInfo {
  name: string;
  version: string;
}

export interface PythonPackageResult extends SandboxRunResult {
  packages?: PythonPackageInfo[];
  parse_warning?: string;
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
  /** Workspace root for the files, sandbox and Python package capabilities. */
  workspace?: AgentWorkspaceOptions;
  /** Native SDK capabilities. Unspecified groups retain the SDK defaults. */
  capabilities?: Partial<Record<AgentCapabilityName, boolean>>;
}

export interface RpcHandshake {
  protocol: string;
  protocol_version: string;
  sdk_version: string;
  capabilities: string[];
}

/** Effective Runtime endpoint selected by the Python SDK configuration. */
export interface RuntimeConnectionConfig {
  runtime_url: string;
  runtime_port: number | null;
}

export interface AgentCreateResult {
  agent_id: string;
  session_id: string | null;
  registered_tools: string[];
  available_tools: string[];
  memory_enabled: boolean;
  notes_enabled: boolean;
  capabilities?: AgentCapabilitiesState;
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
  capabilities?: AgentCapabilitiesState;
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

export interface AudioTranscriptionResult {
  text: string;
  language: string;
  provider: string;
  sample_rate: number;
  duration_s: number;
}

export interface AudioSynthesisResult {
  audio: Uint8Array;
  sample_rate: number | null;
  provider: string;
  voice: string;
  content_type: string;
}

export interface AudioChunk {
  audio: Uint8Array;
  sample_rate: number;
  provider: string;
  voice: string;
  text: string;
  sequence: number;
}
