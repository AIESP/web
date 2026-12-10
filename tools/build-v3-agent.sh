#!/bin/sh
set -eu
task_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$task_root"
agent_target=${CARGO_TARGET_DIR:-"$task_root/target"}
agent_bindgen=${WASM_BINDGEN:-wasm-bindgen}
if ! command -v "$agent_bindgen" >/dev/null 2>&1; then
  echo 'Install wasm-bindgen-cli 0.2.130, or set WASM_BINDGEN to that executable.' >&2
  exit 1
fi
if [ "$("$agent_bindgen" --version)" != 'wasm-bindgen 0.2.130' ]; then
  echo 'The Agent WASM build requires wasm-bindgen-cli 0.2.130.' >&2
  exit 1
fi
# Normalize source locations in shipped binaries; preserve caller flags.
RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$task_root=/src/aiesp --remap-path-prefix=$HOME=/home/alice" CARGO_TARGET_DIR="$agent_target" cargo build --locked --release --target wasm32-unknown-unknown -p aiesp-agent-wasm
"$agent_bindgen" "$agent_target/wasm32-unknown-unknown/release/aiesp_agent_wasm.wasm" --target web --out-dir web/platform/v3/agent/wasm --out-name aiesp_agent_wasm
