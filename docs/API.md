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

Client-level methods:

| Method | Description |
|---|---|
| `client.agent.create(options)` | Create a Python `AsyncAgent`; accepts Agent constructor options and optional TypeScript host tools. |
| `client.onEvent(listener)` | Subscribe to all unsolicited Agent/stream events. Returns an unsubscribe function. |
| `client.ping()` | Check that the worker is responsive. |
| `client.info()` | Read the worker and SDK versions plus Agent count. |
| `client.sessions.*` | Use the Python SDK's persistent SQLite session store. |
| `client.memory.*` | Call the ARC Memory client hosted by the worker. |
| `client.runtime.*` | Read Runtime status, capabilities, version and memory statistics. |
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

See the Python SDK's [RPC bridge protocol reference](https://github.com/ARC-V2-AI/inference-client/blob/main/docs/RPC_BRIDGE.md)
for method names, framing, lifecycle and security details.

## Error handling and security

RPC failures reject the relevant Promise with `RpcError`, `RpcProtocolError`, or
`RpcProcessError`. Stream failures are raised while iterating and also reject
the `streamWithResult().result` Promise. The worker is a local child process;
it does not bind a TCP port or authenticate remote clients.

TypeScript tool handlers execute with the permissions of the Bun process. They
must validate file paths, commands, network access and side effects themselves.
The RPC bridge does not turn a host tool into a sandbox.
