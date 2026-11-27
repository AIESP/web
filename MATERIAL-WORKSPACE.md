# AIESP material workspace

The AIESP/web core mounts one pinned Git submodule per brand at `materials/<brand>`. Each brand repository contains `runtime/` and `sources/`; the six brands are M5Stack, Waveshare, Seeed, LILYGO, CloudZao and Espressif. Small unbranded shared files, including `web/platform/knowledge/index.json`, remain in core. `archives/research-evidence` is an optional internal archive at a pinned private revision, without a public archive gitlink or Release download lock. The module IDs and manifest paths in `config/material-workspace.json` remain stable.

After cloning, run `git submodule update --init --recursive`. Before serving `web/`, run `python3 tools/material-workspace.py assemble --profile runtime`. Before rebuilding models or running the complete validation suite, obtain the authorized pinned internal archive at `archives/research-evidence` and then assemble `--profile full`. Authorized CI checks it out separately with a read-only deploy key. The runtime profile does not require the research archive. Check the result with `python3 tools/material-workspace.py verify --profile full`.

Core catalogs, emulator implementations, adapters and tests remain in the core. Brand controller, accessory and shared indexes reference those catalogs; hidden mechanical SKUs are retained under their parent controller as `visualVariants`, without changing product or firmware IDs.

After an intentional change to a file already listed in `coreFiles`, run `python3 tools/material-workspace.py refresh-core-lock` and review its change list and lock diff. This requires every material module, verifies its original payload, preserves `originalSha256`, and updates only current core bytes, hashes and modes. It does not accept changed material manifests or repair damaged objects. Commit the reviewed lock with the core edit; `verify` stays strict.

Register a new core file explicitly with `refresh-core-lock --add-core <path>` (repeatable). New entries are marked `addedAfterImport`; they have no imported-source receipt. Material, archive, generated-output and lock-self paths are rejected.

See [the repository layout and maintenance workflow](docs/platform/material-repository-layout.md) for source preservation, submodule updates and export instructions.
