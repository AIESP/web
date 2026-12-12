# Project source durability

Unique project inputs (`kind: source`) use IndexedDB for both the original bytes
and their content receipt. They commit in the same transaction. This includes
large imported mechanical meshes, firmware binaries and retained CAD inputs;
the per-asset limit remains 64 MiB and the logical project-store budget remains
256 MiB by default. Locally built firmware referenced by the project also
commits with its metadata in IndexedDB. Other rebuildable `derived` and
`cache` assets can use OPFS. This keeps the data out of public shares.

When a legacy local build has a missing or damaged image, opening the project
can retire the affected derived image set. The project retains its source
files and a record of the unavailable build. Imported firmware, original
models and other controllers' intact builds stay in place. The user can
rebuild that target or explicitly select an import. Missing original files
and temporary storage access failures do not qualify for this recovery.

Legacy external source receipts are supported. A read or project save verifies
the source size and SHA-256, writes its bytes and updated receipt together in
IndexedDB, then retires the old OPFS file. A failed transaction preserves the
existing file. A failed retirement retains a cleanup receipt; cleanup verifies
that the committed replacement is intact before unlinking the old file. This
avoids a permanent large duplicate and protects the last verified copy.

Project save also verifies its currently referenced local inputs. If a unique
input is missing or damaged, it does not advance the saved project or report a
successful save. Its original project metadata and asset receipt remain
available. The error asks for the original project ZIP or source input; a hash
receipt alone cannot reconstruct user-authored data.

The built-in Stackoma example has a narrow recovery path. Its archive byte
length and SHA-256, plus each original asset's hash/size/MIME, are pinned in
`examples/stackoma-v6/recovery-assets.js`. A failed source receipt must match that
manifest and the stored project's references before any package fetch occurs.
Recovery restores only matching original bytes into the saved baseline. It
retains custom source files, mechanical edits, layout, controller state records
and device Flash/TF storage. Services emit a `source-assets-recovered` information
event with `projectId`, `assetCount`, and `message`; `services.sourceRecovery`
retains the last notice for UI mounted after initialization. Success does not
use the error-modal channel. Unknown user inputs do not trigger an automatic download.
The archive-generation tool writes the manifest alongside its ZIP.

The motivating failure was observed in independent browser profiles: source
receipts remained while their OPFS namespace contained no files. A fresh
create/save/open/reload sequence also passed, so the action that removed those
external files has not been established. The repaired failure is the durable
storage boundary: unique data no longer relies on a separate OPFS file being
present while an IndexedDB receipt advertises a successful save.

Regression checks cover independent store reopening, project switching, exact
ZIP round trips, 64 MiB sources, unavailable external files, injected transaction
and cleanup failures, and trusted-versus-user recovery decisions:

```sh
node --test tools/platform-v3-source-durability-test.mjs \
  tools/platform-v3-project-test.mjs tools/platform-v3-project-zip-test.mjs \
  tools/platform-v3-project-stickers-test.mjs tools/platform-v3-target-firmware-test.mjs
```

`tools/fixtures/v3-source-durability-browser-check.js` also runs against real
IndexedDB in a fresh task-owned browser profile. It saves the built-in 14.5 MB
GLB plus a custom bracket/source edit, saves a separate project, reloads the
page, and verifies every source hash after a ZIP round trip without OPFS.
