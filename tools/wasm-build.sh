#!/bin/sh
# Build the WebAssembly emulator and put it where web/run.html?wasm expects it.
#   tools/wasm-build.sh            -> web/wasm/esp32sim.wasm
#   python3 -m http.server -d web 8790 ; open http://127.0.0.1:8790/run.html?wasm
set -e
cd "$(dirname "$0")/.."
rustup target list --installed | grep -q wasm32-unknown-unknown || rustup target add wasm32-unknown-unknown
# a non-rustup cargo/rustc on PATH (Homebrew) has no wasm32 std: build with rustup's toolchain
RUSTC="$(rustup which rustc)"; export RUSTC
CARGO="$(rustup which cargo)"
. ./tools/wasm-rustflags.sh
# Keep the selected compiler flags, adding mandatory source-path privacy rules.
# Cargo's encoded form preserves each remap argument even when paths contain spaces.
WASM_BUILD_SYSROOT="$("$RUSTC" --print sysroot)"
CARGO_ENCODED_RUSTFLAGS="$(node tools/wasm-path-policy.mjs flags "$PWD" "$WASM_BUILD_SYSROOT")"; export CARGO_ENCODED_RUSTFLAGS
# rust-lld looks for libLLVM.dylib next to itself; the toolchain keeps it in lib/
DYLD_FALLBACK_LIBRARY_PATH="$(dirname "$(dirname "$RUSTC")")/lib${DYLD_FALLBACK_LIBRARY_PATH:+:$DYLD_FALLBACK_LIBRARY_PATH}"; export DYLD_FALLBACK_LIBRARY_PATH
"$CARGO" build --release --target wasm32-unknown-unknown -p esp32sim-wasm
cp target/wasm32-unknown-unknown/release/esp32sim_wasm.wasm web/wasm/esp32sim.wasm
# Keep the measured artifact by default; Binaryen is a separate experiment.
if [ "${WASM_OPT:-0}" = 1 ]; then wasm-opt -O3 -g -o web/wasm/esp32sim.wasm web/wasm/esp32sim.wasm; fi
node tools/wasm-path-policy.mjs check web/wasm/esp32sim.wasm "$PWD" "$WASM_BUILD_SYSROOT"
ls -la web/wasm/esp32sim.wasm
