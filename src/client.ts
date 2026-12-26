import { StdioRpcClient } from "./rpc-client.js";
import { RpcProcessError, RpcProtocolError } from "./errors.js";
import { ArcAgent, type AgentHandleOptions } from "./agent.js";
import type {
  AgentCreateOptions,
  AgentCreateResult,
  JsonObject,
  JsonValue,
  ProcessSpawnOptions,
  RpcEvent,
  RpcHandshake,
  RpcToolDefinition,
  SessionSummary,
} from "./types.js";

export interface ArcInferenceClientOptions extends ProcessSpawnOptions {}

export class ArcInferenceClient {
  private readonly rpc: StdioRpcClient;
  private readonly shutdownTimeoutMs: number;
  private closed = false;
  readonly handshake: RpcHandshake;

  readonly agent: {
    create: (options?: AgentHandleOptions) => Promise<ArcAgent>;
  };
  readonly sessions: {
    list: (options?: {
      limit?: number;
      offset?: number;
    }) => Promise<SessionSummary[]>;
    search: (
      query: string,
      options?: { limit?: number },
    ) => Promise<SessionSummary[]>;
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
    buildContext: (
      query: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
    retrieve: (
      query: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
    ingest: (
      drafts: Record<string, unknown>[],
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
    remember: (
      content: string,
      fields?: Record<string, unknown>,
    ) => Promise<unknown>;
    rememberFact: (
      subject: string,
      predicate: string,
      object: string,
      fields?: Record<string, unknown>,
    ) => Promise<unknown>;
    rememberEpisode: (
      content: string,
      fields?: Record<string, unknown>,
    ) => Promise<unknown>;
    rememberPreference: (
      subject: string,
      preference: string,
      fields?: Record<string, unknown>,
    ) => Promise<unknown>;
    rememberProcedure: (
      title: string,
      instructions: string,
      fields?: Record<string, unknown>,
    ) => Promise<unknown>;
    list: (options?: Record<string, unknown>) => Promise<unknown>;
    get: (
      memoryId: number,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
    update: (
      memoryId: number,
      fields: Record<string, unknown>,
    ) => Promise<unknown>;
    archive: (memoryId: number, namespace?: string) => Promise<unknown>;
    forget: (memoryId: number, namespace?: string) => Promise<unknown>;
    stats: (namespace?: string) => Promise<unknown>;
    setPersonaEntry: (
      category: string,
      key: string,
      content: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
    setDirective: (
      scope: string,
      key: string,
      content: string,
      options?: Record<string, unknown>,
    ) => Promise<unknown>;
  };
  readonly runtime: {
    status: () => Promise<unknown>;
    capabilities: () => Promise<unknown>;
    version: () => Promise<unknown>;
    memory: () => Promise<unknown>;
  };

  private constructor(
    rpc: StdioRpcClient,
    shutdownTimeoutMs: number,
    handshake: RpcHandshake,
  ) {
    this.rpc = rpc;
    this.shutdownTimeoutMs = shutdownTimeoutMs;
    this.handshake = handshake;

    this.agent = {
      create: async (options = {}) => await this.createAgent(options),
    };
    this.sessions = {
      list: async (options = {}) => await this.call("sessions.list", options),
      search: async (query, options = {}) =>
        await this.call("sessions.search", { query, ...options }),
      get: async (sessionId) =>
        await this.call("sessions.get", { session_id: sessionId }),
      delete: async (sessionId) => {
        const result = await this.call<{ deleted: boolean }>(
          "sessions.delete",
          { session_id: sessionId },
        );
        return result.deleted;
      },
      rename: async (sessionId, title) =>
        await this.call("sessions.rename", { session_id: sessionId, title }),
      export: async (sessionId) => {
        const result = await this.call<{ document: string }>(
          "sessions.export",
          { session_id: sessionId },
        );
        return result.document;
      },
      import: async (document, sessionId) =>
        await this.call("sessions.import", {
          document,
          ...(sessionId ? { session_id: sessionId } : {}),
        }),
    };
    this.memory = {
      health: async () => await this.call("memory.health"),
      identity: async () => await this.call("memory.identity"),
      curiosity: async (limit = 20) =>
        await this.call("memory.curiosity", { limit }),
      buildContext: async (query, options = {}) =>
        await this.call("memory.build_context", { query, ...options }),
      retrieve: async (query, options = {}) =>
        await this.call("memory.retrieve", { query, ...options }),
      ingest: async (drafts, options = {}) =>
        await this.call("memory.ingest", { drafts, ...options }),
      remember: async (content, fields = {}) =>
        await this.call("memory.remember", { content, ...fields }),
      rememberFact: async (subject, predicate, object, fields = {}) =>
        await this.call("memory.remember_fact", {
          subject,
          predicate,
          object,
          ...fields,
        }),
      rememberEpisode: async (content, fields = {}) =>
        await this.call("memory.remember_episode", { content, ...fields }),
      rememberPreference: async (subject, preference, fields = {}) =>
        await this.call("memory.remember_preference", {
          subject,
          preference,
          ...fields,
        }),
      rememberProcedure: async (title, instructions, fields = {}) =>
        await this.call("memory.remember_procedure", {
          title,
          instructions,
          ...fields,
        }),
      list: async (options = {}) =>
        await this.call("memory.list_memories", options),
      get: async (memoryId, options = {}) =>
        await this.call("memory.get_memory", {
          memory_id: memoryId,
          ...options,
        }),
      update: async (memoryId, fields) =>
        await this.call("memory.update_memory", {
          memory_id: memoryId,
          ...fields,
        }),
      archive: async (memoryId, namespace = "default") =>
        await this.call("memory.archive", { memory_id: memoryId, namespace }),
      forget: async (memoryId, namespace = "default") =>
        await this.call("memory.forget", { memory_id: memoryId, namespace }),
      stats: async (namespace = "default") =>
        await this.call("memory.stats", { namespace }),
      setPersonaEntry: async (category, key, content, options = {}) =>
        await this.call("memory.set_persona_entry", {
          category,
          key,
          content,
          ...options,
        }),
      setDirective: async (scope, key, content, options = {}) =>
        await this.call("memory.set_directive", {
          scope,
          key,
          content,
          ...options,
        }),
    };
    this.runtime = {
      status: async () => await this.call("runtime.status"),
      capabilities: async () => await this.call("runtime.capabilities"),
      version: async () => await this.call("runtime.version"),
      memory: async () => await this.call("runtime.memory"),
    };
  }

  static async spawn(
    options: ArcInferenceClientOptions = {},
  ): Promise<ArcInferenceClient> {
    const command = options.command ?? "uv";
    const args = options.args ?? ["run", "arc-inference-rpc"];
    const rpc = StdioRpcClient.spawn({
      command,
      args,
      ...(options.cwd ? { cwd: options.cwd } : {}),
      ...(options.env ? { env: options.env } : {}),
    });
    try {
      const startupTimeoutMs = options.startupTimeoutMs ?? 10_000;
      const handshake = await ArcInferenceClient.withTimeout(
        rpc.request<RpcHandshake>("rpc.handshake", {}),
        startupTimeoutMs,
        "Timed out waiting for the ARC Python RPC worker handshake",
      );
      if (handshake.protocol !== "arc-inference-rpc") {
        throw new RpcProtocolError(
          `Unexpected RPC protocol: ${handshake.protocol}`,
        );
      }
      if (handshake.protocol_version.split(".")[0] !== "1") {
        throw new RpcProtocolError(
          `Unsupported RPC protocol version: ${handshake.protocol_version}`,
        );
      }
      return new ArcInferenceClient(
        rpc,
        options.shutdownTimeoutMs ?? 5_000,
        handshake,
      );
    } catch (error) {
      rpc.kill("SIGTERM");
      throw error;
    }
  }

  onEvent(listener: (event: RpcEvent) => void): () => void {
    return this.rpc.onEvent(listener);
  }

  async ping(): Promise<boolean> {
    const result = await this.call<{ ok: boolean }>("system.ping");
    return result.ok;
  }

  async info(): Promise<Record<string, unknown>> {
    return await this.call("system.info");
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      if (!this.rpc.isClosed) {
        await this.rpc.request("system.shutdown", {});
      }
    } catch {
      // A worker that already exited is already shut down.
    }
    await this.rpc.closeStdin();
    try {
      await this.rpc.waitForExit(this.shutdownTimeoutMs);
    } catch {
      this.rpc.kill("SIGTERM");
      try {
        await this.rpc.waitForExit(1_000);
      } catch {
        this.rpc.kill("SIGKILL");
      }
    }
  }

  private async createAgent(options: AgentHandleOptions): Promise<ArcAgent> {
    const tools = options.tools ?? [];
    const wireTools = tools.map(({ name, description, parameters }) => ({
      name,
      description,
      parameters,
    }));
    const {
      tools: _localTools,
      workspace,
      capabilities,
      ...agentOptions
    } = options;
    const result = await this.call<AgentCreateResult>("agent.create", {
      options: agentOptions as AgentCreateOptions as unknown as JsonObject,
      tools: wireTools as unknown as JsonValue,
      ...(workspace ? { workspace: workspace as unknown as JsonObject } : {}),
      ...(capabilities
        ? { capabilities: capabilities as unknown as JsonObject }
        : {}),
    } as JsonObject);

    for (const tool of tools) {
      this.rpc.registerHostTool(result.agent_id, tool.name, tool.execute);
    }
    return new ArcAgent(this.rpc, result);
  }

  private async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    if (this.closed)
      throw new RpcProcessError("ARC Inference RPC client is closed");
    return await this.rpc.request<T>(method, params as JsonObject);
  }

  private static async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    message: string,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new RpcProtocolError(message)),
        timeoutMs,
      );
    });
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
