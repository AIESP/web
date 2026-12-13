# AIESP Rust/WASM Agent

The agent loop is a Rust wrapper around pinned `rig-agent` / `rig-core` 0.47.2. Rig's `AgentRun` owns model turns, canonical conversation history, tool results, invalid-call recovery and turn accounting. AIESP binds every effect to a project/revision/epoch and adds context/token limits, cancellation and a versioned checkpoint. Browser JavaScript provides model HTTP/SSE transport and the shared command registry; it does not decide the agent's next model/tool step.

Official target support: [Rig](https://github.com/0xPlaygrounds/rig), [AgentRun](https://docs.rs/rig-agent/0.47.2/rig_agent/run/). The dependency was actually checked for `wasm32-unknown-unknown`. MCP remains a native-host extension.

## Build and use

Install `wasm-bindgen-cli` 0.2.130 and the Rust `wasm32-unknown-unknown` target, then run `tools/build-v3-agent.sh`. Set `WASM_BINDGEN` to a non-PATH executable or `CARGO_TARGET_DIR` to a shared cache if required. Generated web bindings and WASM are served locally under `web/platform/v3/agent/wasm/`; runtime use does not require Node or a compiler.

```js
import {createProvider} from './provider.js';
import {createAgentSession} from './session.js';
const provider=createProvider({protocol:'openai-compatible',baseURL,model,apiKey,
  allowBrowserDirect:true}); // Only after the user's direct-connection choice.
const agent=await createAgentSession({registry,getContext,provider,onEvent});
const running=agent.run('Inspect the selected accessory and run its test.');
const checkpoint=await agent.suspend(); // During a running task; pause() is an alias.
await running; // Resolves with status paused once the current operation settles.
// Persist the redacted JSON through the project store; do not copy a worktree.
const result=await agent.resume(checkpoint); // The same or a newly created session.
await agent.cancel();
agent.dispose();
```

`registry.list()` provides `{name,description,inputSchema,mutates}`. `registry.execute(name,args,{context,signal,requestId})` returns structured `{ok,stage,context,value?,error?}`. An applied mutation can advance revision/epoch only within the same project; late model responses require an exact context match. Before asynchronous mutation commit, the registry must enforce its bound context.

`onEvent` emits `state`, `text`, `tool_start`, `tool_result`, `usage`, `error`, `complete`, `paused`, and `text_reset`. `run` and `resume` resolve a structured status/result rather than inventing success after failures. `checkpoint()` returns agent state, never a MCU/physics snapshot.

## Usage and task limits

Pass limits in the second argument to `session.run(prompt, options)`. Omitting `maxTotalTokens` preserves the SDK default of 32,768. A positive integer sets a hard cumulative guard. Once the service reports that much usage, the agent returns a completed answer if available, otherwise it stops with `TOKEN_BUDGET` before the next effect. Set `maxTotalTokens: null` to disable this guard. The workbench does so by default. The turn, per-response output and serialized request size limits still apply.

For a resumable review point use `{maxTotalTokens: null, pauseEveryTokens: 96000}`. After a reply reaches the interval, the agent pauses before the next operation, including the first tool in a batch. The result has `status: 'paused'`, `reason: 'TOKEN_BUDGET'`, `interval`, the name of the next tool when known, and a checkpoint. Use the ordinary resume flow below. The next interval starts at the observed total. An explicit hard guard takes precedence if both apply.

The `usage` event reports cumulative provider counts before a request and again after a reply (`received: true`). Display the latest values without adding snapshots together. A total may be absent, or `partial` may be true for mixed reporting. Repeated input history counts on each call. Missing reports and in-flight requests can put actual charges above either threshold.

## Pause, persist and resume

`await session.suspend()` (alias `pause()`) requests a pause and resolves the redacted, JSON-serializable checkpoint once the task settles. The original `run()` promise resolves `{status:'paused',checkpoint,...}`. UI state passes through `pausing` to `paused`; `phase` identifies model/tool/retry work. A `paused` event carries `{checkpoint,context,interruptedModel}`. `text_reset` tells the UI to discard an interrupted model turn's uncommitted streamed text. If a task finishes before the pause wins the race, its completed checkpoint/status is returned instead of pretending to pause it.

In the model phase, suspend aborts that HTTP request and keeps the same pending model turn. Late responses are ignored. In the tool phase, it does **not** abort the accepted tool: it waits for the actual receipt, records the resulting revision/epoch, then pauses before the next side effect. `cancel()` remains terminal and aborts the session's owned operation. A failed/cancelled checkpoint cannot resume; the project store should replace/remove an older paused checkpoint after Stop.

Pass the persisted checkpoint to a fresh `session.resume(checkpoint)`, or call `resume()` to use this session's last checkpoint. Exact project/revision/epoch is required before any request. Checkpoint format 2 distinguishes an unstarted next tool from a tool already in flight. Only a paused, unstarted tool can be resumed; an in-flight tool still requires receipt reconciliation. Safe format-1 model checkpoints migrate, while legacy pending-tool checkpoints remain refused. Snapshots are bounded to 2 MiB and contain structured state/history/references, never a directory copy or model connection credentials. Persist a settled `suspend()` result for durable continuation; an arbitrary in-flight `checkpoint()` may intentionally be non-resumable.

The browser uses an owned module Worker. Node tests may provide `wasmBytes` and use the same real compiled module inline. Stop aborts only this session's network/tool request. Dispose terminates only its own Worker.

## Providers and evidence

OpenAI Chat Completions / compatible and Anthropic Messages transports support streamed text, canonical tool calls/results, usage when reported, bounded errors and cancellation. Each API connection is held in a closure, not the Rust config or checkpoint. No keys are written to localStorage. Known-key redaction also covers a key split across SSE text frames. Endpoint URLs with credentials/query/fragment are rejected; redirects and credential cookies are disabled.

Browser direct calls require explicit opt-in and actual CORS/mixed-content support. A user-controlled local host/proxy may be supplied through a provider adapter; this package does not provide or select a public proxy. Node HTTP success is not browser CORS evidence.

Run `cargo test -p aiesp-agent-core`, `node --test tools/platform-v3-agent-test.mjs`, and the opt-in live test:

```sh
node tools/v3-agent-live-test.mjs --config /path/to/opencode.json --provider strata --receipt output/v3-agent-live.json
node tools/v3-agent-live-test.mjs --config /path/to/opencode.json --provider strata --protocol anthropic --receipt output/v3-agent-anthropic.json
node tools/v3-agent-live-test.mjs --config /path/to/opencode.json --provider strata --suspend-on-first-tool --checkpoint output/paused.json --receipt output/v3-agent-suspend.json
```

The live test reads credentials in-process, runs a real model request and actual isolated project write/read tools through the compiled Rust WASM, and records only redacted aggregate evidence. Both configured OpenAI-compatible and native Anthropic Messages routes have passed actual model/tool acceptance. The suspend variant writes a checkpoint, disposes the original session, reads the checkpoint and resumes with one actual write and one read. This verifies tool execution; it does not certify firmware compilation or MCU behavior. Those require the build host and real runtime tools during integration.

To test the paired local relay, pass `--local-relay-pairing-file /private/path/to/pairing.json` (with `{baseUrl,token}`), plus `--model` or the OpenCode config for model selection. The browser client module is dynamically loaded only for that option; `--local-relay-client /path/to/client.js` permits isolated worktree integration tests. Pairing/upstream secrets are excluded from receipts.
