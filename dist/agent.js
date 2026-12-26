export class ArcAgent {
    id;
    registeredTools;
    toolSurface;
    get availableTools() {
        return [...this.toolSurface];
    }
    memoryEnabled;
    notesEnabled;
    capabilitySnapshot;
    /** List and dynamically change native SDK capabilities without recreating this Agent. */
    capabilities = {
        list: async () => this.applyCapabilityState(await this.request("agent.capabilities.list", {
            agent_id: this.id,
        })),
        enable: async (selection) => this.applyCapabilityState(await this.request("agent.capabilities.enable", { agent_id: this.id, names: this.capabilityNames(selection) })),
        disable: async (selection) => this.applyCapabilityState(await this.request("agent.capabilities.disable", { agent_id: this.id, names: this.capabilityNames(selection) })),
        set: async (names) => this.applyCapabilityState(await this.request("agent.capabilities.set", {
            agent_id: this.id,
            names: [...names],
        })),
    };
    /** Direct SDK File API access, gated by the Agent's `files` capability. */
    files = {
        read: async (path, options = {}) => await this.request("agent.files.read", {
            agent_id: this.id,
            path,
            ...options,
        }),
        write: async (path, content, options = {}) => await this.request("agent.files.write", {
            agent_id: this.id,
            path,
            content,
            create_parents: options.createParents ?? true,
        }),
        list: async (options = {}) => await this.request("agent.files.list", {
            agent_id: this.id,
            ...options,
        }),
    };
    /** Direct access to the SDK's fail-closed Linux Bubblewrap sandbox. */
    sandbox = {
        status: async () => await this.request("agent.sandbox.status", {
            agent_id: this.id,
        }),
        run: async (command, options = {}) => await this.request("agent.sandbox.run", {
            agent_id: this.id,
            command,
            cwd: options.cwd ?? ".",
            ...(options.timeoutS !== undefined
                ? { timeout_s: options.timeoutS }
                : {}),
            ...(options.env ? { env: options.env } : {}),
        }),
        startProcess: async (command, options = {}) => await this.request("agent.sandbox.start_process", {
            agent_id: this.id,
            command,
            cwd: options.cwd ?? ".",
            ...(options.env ? { env: options.env } : {}),
        }),
        processStatus: async (processId) => await this.request("agent.sandbox.process_status", {
            agent_id: this.id,
            process_id: processId,
        }),
        processOutput: async (processId) => await this.request("agent.sandbox.process_output", {
            agent_id: this.id,
            process_id: processId,
        }),
        stopProcess: async (processId, options = {}) => await this.request("agent.sandbox.stop_process", {
            agent_id: this.id,
            process_id: processId,
            grace_s: options.graceS ?? 2,
        }),
    };
    /** Python packages installed in the workspace-persistent sandbox venv. */
    packages = {
        install: async (packageSpec, options = {}) => await this.request("agent.packages.install", {
            agent_id: this.id,
            package: packageSpec,
            upgrade: options.upgrade ?? false,
        }),
        list: async () => await this.request("agent.packages.list", {
            agent_id: this.id,
        }),
        uninstall: async (packageName) => await this.request("agent.packages.uninstall", {
            agent_id: this.id,
            package: packageName,
        }),
        clearCache: async () => await this.request("agent.packages.clear_cache", { agent_id: this.id }),
        resetEnvironment: async () => await this.request("agent.packages.reset_environment", { agent_id: this.id }),
    };
    rpc;
    closed = false;
    notes = {
        add: async (content, options = {}) => await this.request("agent.notes.add", {
            agent_id: this.id,
            content,
            ...options,
        }),
        update: async (noteId, fields = {}) => await this.request("agent.notes.update", {
            agent_id: this.id,
            note_id: noteId,
            ...fields,
        }),
        get: async (noteId) => await this.request("agent.notes.get", {
            agent_id: this.id,
            note_id: noteId,
        }),
        search: async (query = "", options = {}) => await this.request("agent.notes.search", {
            agent_id: this.id,
            query,
            ...options,
        }),
        clear: async (noteId) => {
            const result = await this.request("agent.notes.clear", {
                agent_id: this.id,
                ...(noteId ? { note_id: noteId } : {}),
            });
            return result.cleared;
        },
    };
    context = {
        create: async () => await this.request("agent.context.create", { agent_id: this.id }),
        status: async () => await this.request("agent.context.status", { agent_id: this.id }),
        suspend: async () => await this.request("agent.context.suspend", { agent_id: this.id }),
        resume: async () => await this.request("agent.context.resume", { agent_id: this.id }),
        release: async () => await this.request("agent.context.release", { agent_id: this.id }),
    };
    constructor(rpc, result) {
        this.rpc = rpc;
        this.id = result.agent_id;
        this.registeredTools = result.registered_tools;
        this.toolSurface = [...result.available_tools];
        this.memoryEnabled = result.memory_enabled;
        this.notesEnabled = result.notes_enabled;
        if (result.capabilities !== undefined) {
            this.capabilitySnapshot = result.capabilities;
        }
    }
    /** Last known server-side capability state returned by create/list/toggle operations. */
    get capabilityState() {
        return this.capabilitySnapshot;
    }
    capabilityNames(selection) {
        return typeof selection === "string" ? [selection] : [...selection];
    }
    applyCapabilityState(state) {
        this.capabilitySnapshot = state;
        this.toolSurface = [...state.available_tools];
        this.memoryEnabled = state.capabilities.memory.enabled;
        this.notesEnabled = state.capabilities.notes.enabled;
        return state;
    }
    async info() {
        this.assertOpen();
        const info = await this.rpc.request("agent.info", {
            agent_id: this.id,
        });
        if (info.capabilities)
            this.applyCapabilityState(info.capabilities);
        return info;
    }
    async messages() {
        this.assertOpen();
        return await this.rpc.request("agent.messages.list", {
            agent_id: this.id,
        });
    }
    async compact(options = {}) {
        this.assertOpen();
        return await this.rpc.request("agent.compact", {
            agent_id: this.id,
            ...options,
        });
    }
    async addAttachmentReference(reference) {
        this.assertOpen();
        await this.rpc.request("agent.attachment.add_reference", {
            agent_id: this.id,
            reference,
        });
    }
    async chat(prompt, options = {}) {
        this.assertOpen();
        return await this.rpc.request("agent.chat", {
            agent_id: this.id,
            prompt,
            options: options,
        });
    }
    stream(prompt, options = {}) {
        this.assertOpen();
        return this.eventsFromRpc(prompt, options);
    }
    streamWithResult(prompt, options = {}) {
        this.assertOpen();
        const iterator = this.rpc.stream("agent.stream", {
            agent_id: this.id,
            prompt,
            options: options,
        });
        let resolveResult;
        let rejectResult;
        const result = new Promise((resolve, reject) => {
            resolveResult = resolve;
            rejectResult = reject;
        });
        // Avoid an unhandled-rejection warning when consumers only iterate events
        // and intentionally do not await the optional final result.
        void result.catch(() => undefined);
        const events = (async function* () {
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
            }
            catch (error) {
                completed = true;
                rejectResult(error);
                throw error;
            }
            finally {
                if (!completed) {
                    try {
                        await iterator.return(undefined);
                    }
                    catch {
                        /* cancellation is best effort */
                    }
                    rejectResult(new Error("Agent stream ended before its final result was received"));
                }
            }
        })();
        return { events, result };
    }
    async *eventsFromRpc(prompt, options) {
        const stream = this.rpc.stream("agent.stream", {
            agent_id: this.id,
            prompt,
            options: options,
        });
        while (true) {
            const next = await stream.next();
            if (next.done)
                return next.value;
            yield next.value;
        }
    }
    async runPython(prompt, options = {}) {
        this.assertOpen();
        return await this.rpc.request("agent.run_python", {
            agent_id: this.id,
            prompt,
            options: options,
        });
    }
    async runSubagent(prompt, options = {}) {
        this.assertOpen();
        return await this.rpc.request("agent.run_subagent", {
            agent_id: this.id,
            prompt,
            options: options,
        });
    }
    async cancel() {
        this.assertOpen();
        const result = await this.rpc.request("agent.cancel", { agent_id: this.id });
        return result.cancelled;
    }
    async save(options = {}) {
        this.assertOpen();
        return await this.rpc.request("agent.save", {
            agent_id: this.id,
            ...(options.sessionId ? { session_id: options.sessionId } : {}),
            ...(options.title ? { title: options.title } : {}),
        });
    }
    async openSession(sessionId) {
        this.assertOpen();
        await this.rpc.request("agent.open_session", {
            agent_id: this.id,
            session_id: sessionId,
        });
    }
    async getState() {
        this.assertOpen();
        return await this.rpc.request("agent.state.get", {
            agent_id: this.id,
        });
    }
    async restoreState(state) {
        this.assertOpen();
        await this.rpc.request("agent.state.restore", {
            agent_id: this.id,
            state: state,
        });
    }
    async listTools() {
        this.assertOpen();
        return await this.rpc.request("agent.tools.list", { agent_id: this.id });
    }
    async setAvailableTools(names) {
        this.assertOpen();
        const result = await this.rpc.request("agent.tools.set", {
            agent_id: this.id,
            names,
        });
        this.toolSurface = [...result.available];
        if (this.capabilitySnapshot)
            this.capabilitySnapshot.available_tools = [...result.available];
        return result.available;
    }
    async reset() {
        this.assertOpen();
        await this.rpc.request("agent.reset", { agent_id: this.id });
    }
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        try {
            await this.rpc.request("agent.close", { agent_id: this.id });
        }
        finally {
            this.rpc.unregisterAgentTools(this.id);
        }
    }
    request(method, params) {
        this.assertOpen();
        return this.rpc.request(method, params);
    }
    assertOpen() {
        if (this.closed)
            throw new Error(`ARC agent ${this.id} is closed`);
    }
}
