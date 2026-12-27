# API Reference

The package exports `ArcInferenceClient`, `ArcAgent`, the RPC error classes, and
TypeScript types from `src/index.ts`.

## Start and stop the Python worker

```ts
const client = await ArcInferenceClient.spawn({
  command: "uv",
  args: ["run", "arc-inference-rpc"],
  cwd: "../python",
  startupTimeoutMs: 10_000,
  shutdownTimeoutMs: 5_000,
});

await client.close();
```

`spawn()` starts one persistent child process, performs `rpc.handshake`, checks
the protocol major version, and returns only after a compatible worker responds.
The default command is `uv run arc-inference-rpc`. Standard output is reserved
for protocol frames; the child stderr is inherited by the parent process.
The worker uses the normal SDK environment configuration. If this service must
use a different Runtime, pass an explicit URL including its port:

```ts
const client = await ArcInferenceClient.spawn({
  runtimeUrl: "http://127.0.0.1:7852",
});
const endpoint = await client.runtime.config();
```

Client-level methods:

| Method | Description |
|---|---|
| `client.agent.create(options)` | Create a Python `AsyncAgent`; accepts Agent constructor options and optional TypeScript host tools. |
| `client.onEvent(listener)` | Subscribe to all unsolicited Agent/stream events. Returns an unsubscribe function. |
| `client.ping()` | Check that the worker is responsive. |
| `client.info()` | Read the worker and SDK versions plus Agent count. |
| `client.sessions.*` | Use the Python SDK's persistent SQLite session store. |
| `client.memory.*` | Call the ARC Memory client hosted by the worker. |
| `client.runtime.*` | Read Runtime status, capabilities, version, memory statistics and the effective connection config. |
| `client.close()` | Request graceful worker shutdown, close stdin and escalate to signals on timeout. |

## Create an Agent

`client.agent.create()` accepts the existing Python `AsyncAgent` configuration
fields, including `instructions`, `max_iterations`, sampling and context limits,
`reasoning_effort`, compaction settings, `memory`, `memory_namespace`,
`memory_limit`, `memory_max_chars`, `enable_notes`, `notes_reminder_interval`,
and `session_id`.

The `tools` field is specific to the TypeScript bridge. Each tool definition
contains a name, description, JSON Schema parameter object, and an `execute`
callback. The schema is sent to Python; the callback stays in TypeScript.

```ts
const agent = await client.agent.create({
  instructions: "You are ARC Code.",
  memory: true,
  enable_notes: true,
  tools: [{
    name: "read_project_file",
    description: "Read one file from the active project.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
      additionalProperties: false,
    },
    execute: async ({ path }, { signal }) => {
      // Validate the path and enforce workspace permissions here.
      if (signal?.aborted) throw new Error("Tool call cancelled");
      return await Bun.file(String(path)).text();
    },
  }],
});
```

## Agent methods

| Method | Description |
|---|---|
| `agent.chat(prompt, options?)` | Run a regular Agent turn and receive its final `AgentResult`. |
| `agent.stream(prompt, options?)` | Async generator of stream/Agent events; its generator return value is the final result. |
| `agent.streamWithResult(prompt, options?)` | Return `{ events, result }` so the final result can be awaited after consuming events. |
| `agent.cancel()` | Cancel the Agent's current Python request, if one is active. |
| `agent.info()` | Read Agent status, warning, tool surface, session, and message count. |
| `agent.messages()` | Read a copy of the current logical transcript. |
| `agent.save(options?)` / `agent.openSession(id)` | Persist or restore the Agent through the SDK session store. |
| `agent.getState()` / `agent.restoreState(state)` | Export or restore the versioned Agent state. |
| `agent.compact(options?)` | Run the SDK's manual context compaction operation. |
| `agent.runPython(prompt, options?)` | Use the SDK's opt-in validated Python tool-program path. |
| `agent.runSubagent(prompt, options?)` | Delegate to the SDK's sequential subagent implementation. |
| `agent.addAttachmentReference(reference)` | Attach a durable asset/archive reference to the saved session. |
| `agent.listTools()` / `agent.setAvailableTools(names)` | Inspect and change the tools visible to the model. |
| `agent.reset()` / `agent.close()` | Clear Agent state or release it and its Runtime context. |

`agent.notes` exposes `add`, `update`, `get`, `search` and `clear` for the
Agent's task-scoped scratchpad. `agent.context` exposes `create`, `status`,
`suspend`, `resume` and `release` for the optional retained Runtime context.
Both sets of operations are serialized with turns on the same Agent.

## Streaming events

Each event has a transport-level `kind` and a nested SDK payload in `event`:

- `kind: "stream"` carries decoded model chunks, including text, reasoning,
  tool-call deltas, finish data and usage when supplied by Runtime.
- `kind: "agent"` carries lifecycle and tool events produced by the SDK.

The event object also includes the correlated `request_id`, `agent_id`, and a
per-stream `sequence` for model chunks. No timing or token metrics are invented
by the bridge; it forwards the data emitted by the SDK/Runtime.

## Sessions, Memory and Runtime

Session methods include `list`, `search`, `get`, `delete`, `rename`, `export` and
`import`. Memory methods cover the existing ARC Memory API: health and identity,
curiosity, context building, retrieval, ingestion, remembering memories/facts/
episodes/preferences/procedures, listing, reading, updating, archiving,
forgetting, stats, persona entries and directives. Runtime methods expose
`status`, `capabilities`, `version` and `memory`.

`client.runtime.config()` returns the effective `runtime_url` and `runtime_port`
used by the Python SDK. It reports the worker's configured target; ARC Code can
use that value to present its own connection check and allow an override.
`client.runtime.isUp()` checks `runtime.status` and returns a boolean. It works
on the client directly, without creating an Agent.

See the Python SDK's [RPC bridge protocol reference](https://github.com/ARC-V2-AI/inference-client/blob/main/docs/RPC_BRIDGE.md)
for method names, framing, lifecycle and security details.

## Direct Runtime and audio APIs

The client also exposes the SDK's general JSON request method for Runtime
endpoints that do not have a dedicated TypeScript wrapper:

```ts
const models = await arc.inference.request("GET", "models");
const tokens = await arc.inference.request("POST", "tokenize", {
  jsonBody: { input: "Hello ARC" },
});
```

Audio calls mirror the Python SDK's transcription, synthesis and provider
inspection operations. Transcription accepts a local file path or in-memory
bytes; synthesis returns audio bytes as a `Uint8Array`:

```ts
const transcript = await arc.audio.transcribe("meeting.wav", {
  language: "en",
});
const speech = await arc.audio.synthesize("Hello from ARC.", {
  voice: "default",
  responseFormat: "wav",
});
const providers = await arc.audio.providers();
```

Audio transcription payloads are limited to 20 MiB, matching the SDK. The
general Runtime request accepts JSON endpoints; binary/streaming responses
require a dedicated bridge method.

## Error handling and security

RPC failures reject the relevant Promise with `RpcError`, `RpcProtocolError`, or
`RpcProcessError`. Stream failures are raised while iterating and also reject
the `streamWithResult().result` Promise. The worker is a local child process;
it does not bind a TCP port or authenticate remote clients.

TypeScript tool handlers execute with the permissions of the Bun process. They
must validate file paths, commands, network access and side effects themselves.
The RPC bridge does not turn a host tool into a sandbox.

## Native Agent capabilities

The Python worker registers the SDK's built-in tools. Applications do not need
to define TypeScript callbacks for Notes, Memory, workspace files, the Linux
sandbox or Python package management. Capability groups are configured at
Agent creation and can be changed on the same live Agent.

### Create an Agent with capabilities

```ts
const agent = await arc.agent.create({
  instructions: "You are ARC Code.",
  workspace: {
    root: "/home/user/project",
    share_network: false,
  },
  capabilities: {
    notes: true,
    memory: true,
    files: true,
    sandbox: true,
    python_packages: false,
  },
});
```

Notes default to enabled and Memory defaults to disabled, matching the prior
SDK behavior. Workspace capabilities (`files`, `sandbox`, `python_packages`)
default to disabled and require an existing `workspace.root` on the Python
worker host. `python_packages` automatically enables `sandbox`; disabling
`sandbox` also disables `python_packages`.

| Capability | Native Agent tools | Function |
|---|---|---|
| `notes` | `notes` | Task-scoped notes scratchpad. |
| `memory` | `memory` | Search, remember, update and forget ARC Memory entries. |
| `files` | `read_file`, `write_file`, `list_files` | Read/process, write and list files within the configured workspace. |
| `sandbox` | `run_command`, `start_process`, `process_status`, `process_output`, `stop_process`, `sandbox_status` | Execute and manage processes in the SDK's fail-closed Linux Bubblewrap sandbox. |
| `python_packages` | `install_package`, `list_packages`, `uninstall_package`, `clear_package_cache`, `reset_package_environment` | Manage packages in the workspace-persistent sandbox virtual environment. |

### Change capabilities while the Agent is running

```ts
await agent.capabilities.enable(["files", "sandbox"]);
await agent.capabilities.disable("sandbox");
await agent.capabilities.enable("sandbox");

// Replace the entire native capability selection.
const state = await agent.capabilities.set(["notes", "memory", "files"]);
console.log(state.capabilities, state.available_tools);
```

`agent.capabilities.list()` returns the latest server-side state. Toggling
does not recreate or reset the Agent. Changes made during a streamed turn take
effect at the next model/tool-selection boundary. A tool call or process that
has already started is not rolled back; stop a running process explicitly.

The legacy `agent.setAvailableTools()` API remains available for applications
that manage a low-level tool list. Native groups and TypeScript host tools are
kept distinct by the Python registry; disabling one native group does not
remove host callbacks.

### Direct typed SDK resource APIs

Native SDK resources are also available directly to TypeScript. These calls are
capability-gated, so the matching capability must be enabled first.

```ts
// Workspace file operations use relative paths.
const source = await agent.files.read("src/main.py");
await agent.files.write("src/generated.py", "print('ARC')\\n");
const files = await agent.files.list({ pattern: "**/*.py", limit: 100 });

// Isolated command execution and long-running process management.
const sandboxStatus = await agent.sandbox.status();
const run = await agent.sandbox.run(["python", "-m", "pytest"], {
  cwd: ".",
  timeoutS: 120,
});
const process = await agent.sandbox.startProcess(["python", "-m", "http.server", "8000"]);
const output = await agent.sandbox.processOutput(process.process_id);
await agent.sandbox.stopProcess(process.process_id);

// Packages live in the workspace-persistent sandbox venv.
await agent.packages.install("requests>=2.31");
const installed = await agent.packages.list();
await agent.packages.uninstall("requests");
```

### Security boundaries

- File paths must be workspace-relative. Parent traversal and symlinks resolving
  outside `workspace.root` are rejected.
- Text writes are atomic and limited to 4 MiB (or the configured file limit,
  whichever is smaller). The SDK File API retains its bounded input-file limit.
- File listing is bounded and excludes common dependency/cache directories.
- Sandbox execution requires Linux, Bubblewrap (`bwrap`) and `prlimit`. If the
  isolation backend is unavailable, commands fail closed; they are never run
  unsandboxed as a fallback.
- Sandbox network access is disabled by default. Set `workspace.share_network`
  to `true` only when a command genuinely needs network access.
- Package installation accepts package names/version constraints, not arbitrary
  URLs or filesystem paths.
- Disabling a capability hides its Agent tools and rejects direct operations;
  already-running processes must be stopped explicitly.
