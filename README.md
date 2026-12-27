# ARC Inference Client RPC

A typed Bun/TypeScript client for the ARC V2 Python Inference Client SDK. It starts the optional Python RPC worker as a child process and exposes agents, streaming events, host-side tools, sessions, Memory, and Runtime status through a small TypeScript API.

## Features

- Starts and supervises a persistent Python worker over stdin/stdout.
- Uses JSON-RPC 2.0 with JSON Lines framing and a version handshake.
- Creates the existing Python `AsyncAgent`; it does not reimplement agent orchestration.
- Streams model chunks and Agent lifecycle events through async iterables.
- Supports cancellation, session persistence, direct Agent Notes management, retained Runtime contexts, ARC Memory, Runtime status, Python tool programs, and subagents.
- Supports TypeScript-defined tools: Python calls the TypeScript handler over the same bidirectional RPC connection.
- Ships TypeScript declarations and has no runtime npm dependencies.

## Prerequisites

- Bun 1.1 or newer (Node.js 20+ is supported by the process transport).
- Python 3.11 or newer.
- `uv` installed and available on `PATH`.
- An accessible ARC Inference Runtime; ARC Memory is optional.
- The Python SDK installed with its `rpc` extra in the `uv` project that launches the worker.

## Installation

Install this package in the Bun frontend project:

```bash
bun add github:ARC-V2-AI/inference-client-rpc
```

Install the Python SDK with its optional RPC extra in the adjacent Python project:

```bash
uv add "arc-v2-inference-client[rpc] @ git+https://github.com/ARC-V2-AI/inference-client.git"
```

The `rpc` extra adds the `arc-inference-rpc` command. It does not add FastAPI or another HTTP server.

## Usage

Start the worker from the Bun application. `cwd` should point to the Python uv project where the optional SDK extra is installed.

```ts
import { ArcInferenceClient } from "@arc-v2/inference-client-rpc";

const arc = await ArcInferenceClient.spawn({
  command: "uv",
  args: ["run", "arc-inference-rpc"],
  cwd: "../python",
});

const agent = await arc.agent.create({
  instructions: "You are ARC Code, a coding agent.",
  memory: true,
  enable_notes: true,
  max_iterations: 16,
});

const result = await agent.chat("Explain the structure of this project.");
console.log(result.text);

const status = await agent.info();
console.log(status.session_id, status.available_tools);
const transcript = await agent.messages();

await agent.close();
await arc.close();
```

### Streaming

`agent.stream()` returns an async iterable. Stream events carry the original SDK event payload in `event.event`; Agent lifecycle events have `kind: "agent"` and model stream chunks have `kind: "stream"`.

```ts
const stream = agent.streamWithResult("Inspect the project and summarize it.");
for await (const item of stream.events) {
  if (item.kind === "stream" && typeof item.event.text === "string") {
    process.stdout.write(item.event.text);
  }

  if (item.kind === "agent") {
    console.error("agent event:", item.event.type, item.event.data);
  }
}
const finalResult = await stream.result;
console.log("Final response:", finalResult?.text);
```

`agent.stream()` is also available as a direct async generator. Use manual `next()` iteration when you want to read its final generator return value. Stopping iteration early requests cancellation of the active Python Agent operation. You can also call `await agent.cancel()` explicitly.

### TypeScript tools

Tool implementations remain in TypeScript. Only their JSON Schema and metadata cross the process boundary; the Python Agent invokes the handler through a reverse RPC request.

```ts
const agent = await arc.agent.create({
  instructions: "Use tools when needed.",
  memory: true,
  tools: [{
    name: "read_project_file",
    description: "Read a UTF-8 text file from the active project.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
      additionalProperties: false,
    },
    execute: async ({ path }) => {
      // Add your own workspace/path validation before reading.
      return await Bun.file(String(path)).text();
    },
  }],
});

const result = await agent.chat("Read README.md and summarize the project.");
```

The host application must enforce its own workspace, permission, and input validation rules inside each tool handler. The handler also receives an `AbortSignal` in its second argument; cancellation of the Agent or worker aborts active host-tool callbacks.

### Agent Notes and Runtime contexts

Notes are the Agent's task-scoped scratchpad and are separate from long-term ARC Memory:

```ts
const note = await agent.notes.add("Keep public APIs backward compatible", {
  tags: ["constraint"],
  priority: 5,
});
const matches = await agent.notes.search("public API");
await agent.notes.update(note.id, { content: "Keep the API stable" });
```

Retained Runtime contexts are optional inference accelerators. The durable transcript remains owned by the Python Agent and its session store:

```ts
const context = await agent.context.create();
const contextStatus = await agent.context.status();
await agent.context.suspend();
await agent.context.resume();
await agent.context.release();

// The SDK's compaction implementation is also available over RPC.
const compaction = await agent.compact({ keep_recent_turns: 4 });
await agent.addAttachmentReference({ uri: "arc://workspace/report.pdf", kind: "document" });
```

### Sessions, Memory, and Runtime

```ts
const sessions = await arc.sessions.list({ limit: 20 });
const memory = await arc.memory.retrieve("ARC Code architecture", { limit: 5 });
const runtime = await arc.runtime.status();
const transcript = await arc.audio.transcribe("meeting.wav");
const speech = await arc.audio.synthesize("Hello from ARC.");

// The client exposes the existing ARC Memory operations as typed methods:
await arc.memory.remember("Project uses Bun and Python RPC", { namespace: "projects" });
await arc.memory.rememberFact("ARC Code", "uses", "JSON-RPC over stdio");
const memoryStats = await arc.memory.stats("projects");
```

`arc.audio` mirrors the SDK audio resource for transcription, speech synthesis
and provider inspection. `arc.inference.request()` exposes the SDK's underlying
JSON Runtime request method for endpoints without a dedicated TypeScript
wrapper. Binary audio results are returned as `Uint8Array` values.

An Agent can persist and resume its own transcript:

```ts
const saved = await agent.save({ title: "Project analysis" });
await agent.openSession(String((saved as { id: string }).id));
```

## Worker configuration

`ArcInferenceClient.spawn()` accepts:

| Option | Default | Description |
|---|---|---|
| `command` | `uv` | Worker launcher executable. |
| `args` | `[`"run"`, `"arc-inference-rpc"`]` | Arguments passed to the executable. |
| `runtimeUrl` | unset | Explicit Runtime URL for this worker, including a non-default port. |
| `cwd` | Current directory | Python uv project directory. |
| `env` | Inherited environment | Additional environment variables for Runtime and Memory configuration. |
| `startupTimeoutMs` | `10000` | Time allowed for the RPC handshake. |
| `shutdownTimeoutMs` | `5000` | Time allowed for graceful shutdown before SIGTERM/SIGKILL fallback. |

The Python worker reads the SDK's regular environment configuration, including `ARC_RUNTIME_URL`, `ARC_RUNTIME_API_KEY`, `ARC_MEMORY_URL`, `ARC_MEMORY_API_TOKEN`, and `ARC_SESSION_DB_PATH`. Use `runtimeUrl` when one ARC service must connect to a Runtime endpoint different from the inherited process configuration. `client.runtime.config()` reports the effective Runtime URL and port, and `client.runtime.isUp()` checks availability without creating an Agent.

## Development

```bash
bun install
bun run typecheck
bun run build
bun test
```

The package uses TypeScript strict mode and Node-compatible child-process streams so it can run under Bun without a separate native bridge dependency.

## Protocol overview

- JSON-RPC version: `2.0`.
- Framing: one compact UTF-8 JSON object per line.
- Python stdout: protocol messages only; diagnostics go to stderr.
- Events: `rpc.event` notifications with request correlation and a monotonic per-stream sequence.
- TypeScript tool callbacks: Python sends a normal JSON-RPC request named `host.tool.execute`; TypeScript responds with a JSON-RPC result or error.
- Compatibility: both peers exchange `rpc.handshake` and the protocol version before the client is returned.

See the [TypeScript API reference](docs/API.md) for the complete frontend API and the Python SDK's [`docs/RPC_BRIDGE.md`](https://github.com/ARC-V2-AI/inference-client/blob/main/docs/RPC_BRIDGE.md) for the server contract and method reference.

## License

TODO: choose and add the repository license before publishing this package.

### Native Agent capabilities

The Python worker exposes SDK-owned Agent tools for Notes, ARC Memory,
workspace-confined file operations, the Linux Bubblewrap sandbox and Python
package management. No TypeScript callback is required for these built-in
capabilities. Configure them when creating an Agent and enable/disable them
later without recreating the Agent. See the [API guide](docs/API.md#native-agent-capabilities)
for the capability matrix, direct TypeScript APIs and security boundaries.
