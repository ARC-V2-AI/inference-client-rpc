import type { StdioRpcClient } from "./rpc-client.js";
import type {
  AgentCallOptions,
  AgentCompactionResult,
  AgentCreateOptions,
  AgentCreateResult,
  AgentInfo,
  AgentMessage,
  AgentResult,
  RpcEvent,
  RpcToolDefinition,
} from "./types.js";

export interface AgentHandleOptions extends AgentCreateOptions {
  tools?: RpcToolDefinition[];
}

export class ArcAgent {
  readonly id: string;
  readonly registeredTools: string[];
  private toolSurface: string[];

  get availableTools(): string[] {
    return [...this.toolSurface];
  }
  readonly memoryEnabled: boolean;
  readonly notesEnabled: boolean;
  private readonly rpc: StdioRpcClient;
  private closed = false;

  readonly notes = {
    add: async (content: string, options: { tags?: string[]; priority?: number } = {}) =>
      await this.request("agent.notes.add", { agent_id: this.id, content, ...options }),
    update: async (
      noteId: string,
      fields: { content?: string; tags?: string[]; priority?: number } = {},
    ) => await this.request("agent.notes.update", {
      agent_id: this.id, note_id: noteId, ...fields,
    }),
    get: async (noteId: string) =>
      await this.request("agent.notes.get", { agent_id: this.id, note_id: noteId }),
    search: async (query = "", options: { tags?: string[]; limit?: number } = {}) =>
      await this.request("agent.notes.search", { agent_id: this.id, query, ...options }),
    clear: async (noteId?: string) => {
      const result = await this.request<{ cleared: number }>("agent.notes.clear", {
        agent_id: this.id,
        ...(noteId ? { note_id: noteId } : {}),
      });
      return result.cleared;
    },
  };

  readonly context = {
    create: async () => await this.request<{
      context_id: string; client_id: string; session_id: string | null;
    }>("agent.context.create", { agent_id: this.id }),
    status: async () => await this.request("agent.context.status", { agent_id: this.id }),
    suspend: async () => await this.request("agent.context.suspend", { agent_id: this.id }),
    resume: async () => await this.request("agent.context.resume", { agent_id: this.id }),
    release: async () => await this.request("agent.context.release", { agent_id: this.id }),
  };

  constructor(rpc: StdioRpcClient, result: AgentCreateResult) {
    this.rpc = rpc;
    this.id = result.agent_id;
    this.registeredTools = result.registered_tools;
    this.toolSurface = [...result.available_tools];
    this.memoryEnabled = result.memory_enabled;
    this.notesEnabled = result.notes_enabled;
  }

  async info(): Promise<AgentInfo> {
    this.assertOpen();
    return await this.rpc.request<AgentInfo>("agent.info", { agent_id: this.id });
  }

  async messages(): Promise<AgentMessage[]> {
    this.assertOpen();
    return await this.rpc.request<AgentMessage[]>("agent.messages.list", { agent_id: this.id });
  }

  async compact(options: {
    summary?: Record<string, unknown>;
    keep_recent_turns?: number;
    max_summary_tokens?: number;
    request_overrides?: Record<string, unknown>;
  } = {}): Promise<AgentCompactionResult> {
    this.assertOpen();
    return await this.rpc.request<AgentCompactionResult>("agent.compact", {
      agent_id: this.id,
      ...options,
    } as import("./types.js").JsonObject);
  }

  async addAttachmentReference(reference: import("./types.js").JsonObject): Promise<void> {
    this.assertOpen();
    await this.rpc.request("agent.attachment.add_reference", {
      agent_id: this.id,
      reference,
    });
  }

  async chat(prompt: string, options: AgentCallOptions = {}): Promise<AgentResult> {
    this.assertOpen();
    return await this.rpc.request<AgentResult>("agent.chat", {
      agent_id: this.id,
      prompt,
      options: options as unknown as import("./types.js").JsonObject,
    });
  }

  stream(
    prompt: string,
    options: AgentCallOptions = {},
  ): AsyncGenerator<RpcEvent, AgentResult | undefined, void> {
    this.assertOpen();
    return this.eventsFromRpc(prompt, options);
  }

  streamWithResult(
    prompt: string,
    options: AgentCallOptions = {},
  ): { events: AsyncIterable<RpcEvent>; result: Promise<AgentResult | undefined> } {
    this.assertOpen();
    const iterator = this.rpc.stream<AgentResult>("agent.stream", {
      agent_id: this.id,
      prompt,
      options: options as unknown as import("./types.js").JsonObject,
    });

    let resolveResult!: (value: AgentResult | undefined) => void;
    let rejectResult!: (reason: unknown) => void;
    const result = new Promise<AgentResult | undefined>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });
    // Avoid an unhandled-rejection warning when consumers only iterate events
    // and intentionally do not await the optional final result.
    void result.catch(() => undefined);

    const events = (async function* (): AsyncGenerator<RpcEvent> {
      let completed = false;
      try {
        while (true) {
          const next = await iterator.next();
          if (next.done) {
            completed = true;
            resolveResult(next.value);
            return;
          }
          yield next.value;
        }
      } catch (error) {
        completed = true;
        rejectResult(error);
        throw error;
      } finally {
        if (!completed) {
          try { await iterator.return(undefined); } catch { /* cancellation is best effort */ }
          rejectResult(new Error("Agent stream ended before its final result was received"));
        }
      }
    })();

    return { events, result };
  }

  private async *eventsFromRpc(
    prompt: string,
    options: AgentCallOptions,
  ): AsyncGenerator<RpcEvent, AgentResult | undefined, void> {
    const stream = this.rpc.stream<AgentResult>("agent.stream", {
      agent_id: this.id,
      prompt,
      options: options as unknown as import("./types.js").JsonObject,
    });
    while (true) {
      const next = await stream.next();
      if (next.done) return next.value;
      yield next.value;
    }
  }

  async runPython(
    prompt: string,
    options: { max_steps?: number; max_program_iterations?: number; timeout_s?: number; trace?: boolean } = {},
  ): Promise<unknown> {
    this.assertOpen();
    return await this.rpc.request("agent.run_python", {
      agent_id: this.id,
      prompt,
      options: options as unknown as import("./types.js").JsonObject,
    });
  }

  async runSubagent(
    prompt: string,
    options: { instructions?: string; tool_names?: string[]; [key: string]: unknown } = {},
  ): Promise<unknown> {
    this.assertOpen();
    return await this.rpc.request("agent.run_subagent", {
      agent_id: this.id,
      prompt,
      options: options as unknown as import("./types.js").JsonObject,
    });
  }

  async cancel(): Promise<boolean> {
    this.assertOpen();
    const result = await this.rpc.request<{ cancelled: boolean }>("agent.cancel", { agent_id: this.id });
    return result.cancelled;
  }

  async save(options: { sessionId?: string; title?: string } = {}): Promise<unknown> {
    this.assertOpen();
    return await this.rpc.request("agent.save", {
      agent_id: this.id,
      ...(options.sessionId ? { session_id: options.sessionId } : {}),
      ...(options.title ? { title: options.title } : {}),
    });
  }

  async openSession(sessionId: string): Promise<void> {
    this.assertOpen();
    await this.rpc.request("agent.open_session", { agent_id: this.id, session_id: sessionId });
  }

  async getState(): Promise<Record<string, unknown>> {
    this.assertOpen();
    return await this.rpc.request<Record<string, unknown>>("agent.state.get", { agent_id: this.id });
  }

  async restoreState(state: Record<string, unknown>): Promise<void> {
    this.assertOpen();
    await this.rpc.request("agent.state.restore", { agent_id: this.id, state: state as unknown as import("./types.js").JsonObject });
  }

  async listTools(): Promise<{ registered: string[]; available: string[] }> {
    this.assertOpen();
    return await this.rpc.request("agent.tools.list", { agent_id: this.id });
  }

  async setAvailableTools(names: string[]): Promise<string[]> {
    this.assertOpen();
    const result = await this.rpc.request<{ available: string[] }>("agent.tools.set", {
      agent_id: this.id,
      names,
    });
    this.toolSurface = [...result.available];
    return result.available;
  }

  async reset(): Promise<void> {
    this.assertOpen();
    await this.rpc.request("agent.reset", { agent_id: this.id });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.rpc.request("agent.close", { agent_id: this.id });
    } finally {
      this.rpc.unregisterAgentTools(this.id);
    }
  }

  private request<T = unknown>(method: string, params: import("./types.js").JsonObject): Promise<T> {
    this.assertOpen();
    return this.rpc.request<T>(method, params);
  }

  private assertOpen(): void {
    if (this.closed) throw new Error(`ARC agent ${this.id} is closed`);
  }
}
