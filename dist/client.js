import { StdioRpcClient } from "./rpc-client.js";
import { RpcProcessError, RpcProtocolError } from "./errors.js";
import { ArcAgent } from "./agent.js";
export class ArcInferenceClient {
    rpc;
    shutdownTimeoutMs;
    closed = false;
    handshake;
    agent;
    sessions;
    memory;
    runtime;
    constructor(rpc, shutdownTimeoutMs, handshake) {
        this.rpc = rpc;
        this.shutdownTimeoutMs = shutdownTimeoutMs;
        this.handshake = handshake;
        this.agent = {
            create: async (options = {}) => await this.createAgent(options),
        };
        this.sessions = {
            list: async (options = {}) => await this.call("sessions.list", options),
            search: async (query, options = {}) => await this.call("sessions.search", { query, ...options }),
            get: async (sessionId) => await this.call("sessions.get", { session_id: sessionId }),
            delete: async (sessionId) => {
                const result = await this.call("sessions.delete", { session_id: sessionId });
                return result.deleted;
            },
            rename: async (sessionId, title) => await this.call("sessions.rename", { session_id: sessionId, title }),
            export: async (sessionId) => {
                const result = await this.call("sessions.export", { session_id: sessionId });
                return result.document;
            },
            import: async (document, sessionId) => await this.call("sessions.import", {
                document,
                ...(sessionId ? { session_id: sessionId } : {}),
            }),
        };
        this.memory = {
            health: async () => await this.call("memory.health"),
            identity: async () => await this.call("memory.identity"),
            curiosity: async (limit = 20) => await this.call("memory.curiosity", { limit }),
            buildContext: async (query, options = {}) => await this.call("memory.build_context", { query, ...options }),
            retrieve: async (query, options = {}) => await this.call("memory.retrieve", { query, ...options }),
            ingest: async (drafts, options = {}) => await this.call("memory.ingest", { drafts, ...options }),
            remember: async (content, fields = {}) => await this.call("memory.remember", { content, ...fields }),
            rememberFact: async (subject, predicate, object, fields = {}) => await this.call("memory.remember_fact", {
                subject,
                predicate,
                object,
                ...fields,
            }),
            rememberEpisode: async (content, fields = {}) => await this.call("memory.remember_episode", { content, ...fields }),
            rememberPreference: async (subject, preference, fields = {}) => await this.call("memory.remember_preference", {
                subject,
                preference,
                ...fields,
            }),
            rememberProcedure: async (title, instructions, fields = {}) => await this.call("memory.remember_procedure", {
                title,
                instructions,
                ...fields,
            }),
            list: async (options = {}) => await this.call("memory.list_memories", options),
            get: async (memoryId, options = {}) => await this.call("memory.get_memory", {
                memory_id: memoryId,
                ...options,
            }),
            update: async (memoryId, fields) => await this.call("memory.update_memory", {
                memory_id: memoryId,
                ...fields,
            }),
            archive: async (memoryId, namespace = "default") => await this.call("memory.archive", { memory_id: memoryId, namespace }),
            forget: async (memoryId, namespace = "default") => await this.call("memory.forget", { memory_id: memoryId, namespace }),
            stats: async (namespace = "default") => await this.call("memory.stats", { namespace }),
            setPersonaEntry: async (category, key, content, options = {}) => await this.call("memory.set_persona_entry", {
                category,
                key,
                content,
                ...options,
            }),
            setDirective: async (scope, key, content, options = {}) => await this.call("memory.set_directive", {
                scope,
                key,
                content,
                ...options,
            }),
        };
        this.runtime = {
            isUp: async () => {
                try {
                    await this.call("runtime.status");
                    return true;
                }
                catch {
                    return false;
                }
            },
            status: async () => await this.call("runtime.status"),
            capabilities: async () => await this.call("runtime.capabilities"),
            version: async () => await this.call("runtime.version"),
            memory: async () => await this.call("runtime.memory"),
            config: async () => await this.call("runtime.config"),
        };
    }
    static async spawn(options = {}) {
        const command = options.command ?? "uv";
        const args = [
            ...(options.args ?? ["run", "arc-inference-rpc"]),
            ...(options.runtimeUrl ? ["--runtime-url", options.runtimeUrl] : []),
        ];
        const rpc = StdioRpcClient.spawn({
            command,
            args,
            ...(options.cwd ? { cwd: options.cwd } : {}),
            ...(options.env ? { env: options.env } : {}),
        });
        try {
            const startupTimeoutMs = options.startupTimeoutMs ?? 10_000;
            const handshake = await ArcInferenceClient.withTimeout(rpc.request("rpc.handshake", {}), startupTimeoutMs, "Timed out waiting for the ARC Python RPC worker handshake");
            if (handshake.protocol !== "arc-inference-rpc") {
                throw new RpcProtocolError(`Unexpected RPC protocol: ${handshake.protocol}`);
            }
            if (handshake.protocol_version.split(".")[0] !== "1") {
                throw new RpcProtocolError(`Unsupported RPC protocol version: ${handshake.protocol_version}`);
            }
            return new ArcInferenceClient(rpc, options.shutdownTimeoutMs ?? 5_000, handshake);
        }
        catch (error) {
            rpc.kill("SIGTERM");
            throw error;
        }
    }
    onEvent(listener) {
        return this.rpc.onEvent(listener);
    }
    async ping() {
        const result = await this.call("system.ping");
        return result.ok;
    }
    async info() {
        return await this.call("system.info");
    }
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        try {
            if (!this.rpc.isClosed) {
                await this.rpc.request("system.shutdown", {});
            }
        }
        catch {
            // A worker that already exited is already shut down.
        }
        await this.rpc.closeStdin();
        try {
            await this.rpc.waitForExit(this.shutdownTimeoutMs);
        }
        catch {
            this.rpc.kill("SIGTERM");
            try {
                await this.rpc.waitForExit(1_000);
            }
            catch {
                this.rpc.kill("SIGKILL");
            }
        }
    }
    async createAgent(options) {
        const tools = options.tools ?? [];
        const wireTools = tools.map(({ name, description, parameters }) => ({
            name,
            description,
            parameters,
        }));
        const { tools: _localTools, workspace, capabilities, ...agentOptions } = options;
        const result = await this.call("agent.create", {
            options: agentOptions,
            tools: wireTools,
            ...(workspace ? { workspace: workspace } : {}),
            ...(capabilities
                ? { capabilities: capabilities }
                : {}),
        });
        for (const tool of tools) {
            this.rpc.registerHostTool(result.agent_id, tool.name, tool.execute);
        }
        return new ArcAgent(this.rpc, result);
    }
    async call(method, params = {}) {
        if (this.closed)
            throw new RpcProcessError("ARC Inference RPC client is closed");
        return await this.rpc.request(method, params);
    }
    static async withTimeout(promise, timeoutMs, message) {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new RpcProtocolError(message)), timeoutMs);
        });
        try {
            return await Promise.race([promise, timeout]);
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    }
}
