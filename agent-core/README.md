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
const result=await agent.run('Inspect the selected accessory and run its test.');
await agent.cancel();
agent.dispose();
```

`registry.list()` provides `{name,description,inputSchema,mutates}`. `registry.execute(name,args,{context,signal,requestId})` returns structured `{ok,stage,context,value?,error?}`. An applied mutation can advance revision/epoch only within the same project; late model responses require an exact context match. Before asynchronous mutation commit, the registry must enforce its bound context.

`onEvent` emits `state`, `text`, `tool_start`, `tool_result`, `usage`, `error`, `complete`. `run` and `resume` resolve a structured status/result rather than inventing success after failures. `checkpoint()` returns agent state, never a MCU/physics snapshot. A model-pending checkpoint can resume with the exact same project context. A checkpoint waiting for a tool is refused until its real receipt is reconciled, to avoid replaying a write whose outcome is unknown. Terminal failed/cancelled tasks are not silently restarted.

The browser uses an owned module Worker. Node tests may provide `wasmBytes` and use the same real compiled module inline. Stop aborts only this session's network/tool request. Dispose terminates only its own Worker.

## Providers and evidence

OpenAI Chat Completions / compatible and Anthropic Messages transports support streamed text, canonical tool calls/results, usage when reported, bounded errors and cancellation. Images are explicitly unsupported by this first transport. Each API connection is held in a closure, not the Rust config or checkpoint. No keys are written to localStorage. Known-key redaction also covers a key split across SSE text frames. Endpoint URLs with credentials/query/fragment are rejected; redirects and credential cookies are disabled.

Browser direct calls require explicit opt-in and actual CORS/mixed-content support. A user-controlled local host/proxy may be supplied through a provider adapter; this package does not provide or select a public proxy. Node HTTP success is not browser CORS evidence.

Run `cargo test -p aiesp-agent-core`, `node --test tools/platform-v3-agent-test.mjs`, and the opt-in live test:

```sh
node tools/v3-agent-live-test.mjs --config /path/to/opencode.json --provider strata --receipt output/v3-agent-live.json
```

The live test reads credentials in-process, runs a real model request and actual isolated project write/read tools through the compiled Rust WASM, and records only redacted aggregate evidence. It verifies tool execution; it does not certify firmware compilation or MCU behavior. Those require the build host and real runtime tools during integration.
