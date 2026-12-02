# Pages publication driver

`node tools/publish-platform-pages.mjs web <new-output>` is the Pages workflow
entry point. With no `config/pages-publication.json` in the current commit or
checkout, it runs the ordinary stager and ordinary checker with their unchanged
hard 1,000,000,000-byte limit. There is no automatic remote fallback.

An explicit configuration opts into immutable brand distribution. The file must
match its exact bytes in the triggering core commit. It has exactly four keys,
validated by `config/pages-publication.schema.json` and the driver:

- `schemaVersion`: 1; `mode`: `brand-raw`.
- `brands`: exactly cloudzao, espressif, lilygo, m5stack, seeed and waveshare, each
  containing its real lowercase40hex commit, identical to that core gitlink.
- `models`: unique physical model directory names, not catalog role IDs. Every
  directory must exist and use the generic renderer. Specialized legacy models
  keep local geometry. At most8192 directories may be selected.

The opt-in configuration is committed only after fresh material byte/privacy
gates, real immutable material commits, their publication and actual public
verification. Its six pins must match the containing core commit's real gitlinks.
The complete local runtime/publication gate then checks that committed candidate
before the core or Pages is published. Logical indexes are generated and verified
from each actual build rather than copied between operating systems.
A disabled full source that exceeds Pages capacity still fails the ordinary cap;
adding this driver alone does not make that source deployable.

The enabled path is explicit and fail-closed:

1. Check all six checkout HEADs against the committed gitlinks, read existing
   distribution manifests and require every recorded source40hex commit object.
   Pages checkout uses `fetch-depth: 0` so the fixed data-parent commits survive.
   Missing objects fail; the driver never fetches a mutable ref or changes a
   material checkout. Private research checkout pin and credentials are unchanged.
2. Run the ordinary stager with `--brand-raw-intermediate`. Only its cap is deferred;
   all other checks must succeed. Its marker is `NOT_DEPLOYABLE`.
3. Run `prepare --transport committed` against **this intermediate**, matching
   original material source container plus expanded bytes. Stage aliases and gzip
   headers come from the current CI OS. A Mac-generated logical index is never
   reused. Existing wire blobs are read from their actual fixed material commits.
4. Bind real local objects to a `PENDING_PUBLIC_VERIFICATION` envelope, then perform
   actual HEAD and bounded GET with SHA/length/expanded checks. Only the existing
   verification API may emit the production index and matching public receipt.
5. Run the existing production assembler in an owned process group, including final audit,
   catalogs, knowledge, model/texture/reference closure and full hard byte cap.
   Its source-versus-published checker uses the verified index. The driver requires
   the complete production result; it does not repeat those large remote reads.

The fresh `<output>.brand-raw-work/` holds intermediate, prepared, pending and
verification receipts, outside the upload artifact. An existing output or work
path is refused. An unsuccessful stage is never inferred successful from files
it left. Errors or cancellation return nonzero and prevent the workflow upload;
`publication-failure.json` records the phase. Owned stage/check and final assembler processes use an owned process group for
cancellation, including the assembler's synchronous audit/checker descendants.
The driver reads the real assembler receipt only after a successful child exit.
Public requests receive the abort signal. Other in-process local helper work
completes or fails before its result is accepted.
No capability-only assembler path is used.

The exported driver API accepts a fetch function for controlled tests, and a
command runner for orchestration failure tests. The production CLI exposes no
mock/config-source/verification-bypass switch and always uses native fetch and
the real tools. The fixed toy Git fixture runs those tools and APIs end to end;
its child-only fetch adapter reads exact local Git blobs and forbids actual
networking. Those fixture results are not public raw or product/GPU acceptance.

Register the new driver, schema, test and this document with a fresh core lock
refresh in the fully assembled publication checkout. Enabling the optional config
later also requires registering that new core file and committing its exact
contents. Do not copy an older core lock over newer material pins.

## Bounded public fetch retries

The exported `fetchPublicWithTransportRetry(url, options, {fetchImpl})` is shared
by the driver's public verification phase and may be used by a standalone real
public verifier. Its production default is native fetch; the existing test fetch
injection remains available only through the exported API. There is no CLI mock
or retry-policy switch. The fixed absolute URL, method, credentials, redirect
policy and signal are preserved on every attempt; only HEAD and GET are accepted.

At most three attempts are made, with100ms then250ms abortable backoffs, only
when fetch rejects with an explicit transport code: ECONNRESET, ETIMEDOUT,
EAI_AGAIN, UND_ERR_CONNECT_TIMEOUT, UND_ERR_HEADERS_TIMEOUT or UND_ERR_SOCKET.
For the native `TypeError: fetch failed` wrapper, its immediate cause must carry
one of those codes. Unclassified errors and permanent DNS/TLS errors fail.

A returned Response is handed unchanged to the existing verifier, even for an
HTTP error or redirect. Responses and bodies are never retried by this helper:
HTTP/redirect, SHA, length, decoded geometry, SVG and CORS validation failures
remain failures. Explicit AbortError/TimeoutError/cancellation is not retried.
No alternate URL, mutable ref or provider fallback is introduced. The retry
helper does not alter raw helper/runtime APIs or retry their separate body reads.

## Owned recovery and readable progress

A new configured run writes private recovery state and a random authentication
key in `<output>.brand-raw-work/` (mode0600). `public-progress.json` is a
version1 authenticated envelope, atomically replaced after each complete object.
Its readable `value` contains `completed`, `total`, `updatedAt` and ordered proofs.
It always says `PARTIAL_NOT_DEPLOYABLE`, even when all object proofs are present;
only the complete verifier emits the public index and `PUBLIC_VERIFIED` receipt.
Each proof requires actual pinned HEAD and GET, wildcard CORS on both responses,
wire SHA/length, and the existing geometry decode or self-contained SVG check.
It records the full immutable entry hash and original verification time. No body,
credential or external availability receipt is imported as a checkpoint.

Verification uses at most four slots. The sum of in-flight declared wire plus
decoded geometry bytes is also bounded to256MiB; each existing wire/decoded64MiB
limit remains enforced. This is an object/network budget, not a Node RSS limit:
existing decoders and buffer collectors have temporary scratch allocations.
Proof ordering follows the pending index rather than response completion order.
A failure aborts other owned requests/readers and waits for workers and checkpoint
writes; completed valid proofs remain on disk. Local prepare only hoists per-model
native/source byte receipts outside its candidate filter: the same objects,
source bindings, SHA/length checks and deterministic output remain required.

After a recorded failure in `public-verify` or `final-assemble`, explicitly resume
that exact output and work path from the same core checkout:

```sh
node tools/publish-platform-pages.mjs --resume web <same-output>
```

Resume first authenticates its own state and every proof, then rechecks current
core/config bytes, source inventory, checked intermediate inventory, draft and
pending SHA, all fixed local material commit bytes and their source bindings.
Changed or malformed inputs fail closed before reusing proofs. Proofs from other
runs, old pending files or earlier tools without this recovery state cannot be
adopted. The key detects accidental or edited recovery files; possession of the
entire writable work directory is the trust boundary, not protection against a
hostile local process. Keep this private directory outside uploaded artifacts.

Only previously completed proofs for the identical entry are skipped. Their
original timestamps remain unchanged; the final public receipt names the
checkpoint, original run time, resume time and count reused. A partially written
public index/receipt is accepted only after the complete authenticated proof set
and exact current pending binding validate; mismatching artifacts are preserved
and rejected. Resume does not rewrite model metadata, build timestamps or core IDs.

`publication-failure.json` preserves the first failure; `failure-N.json` retains
each failed attempt. Diagnostics include logical key, immutable URL, HEAD/GET,
request/body/content phase, transport attempt count, and nested cause names/codes
including aggregate causes. URL credentials and queries are removed from error
messages. Progress, state, keys and detailed errors remain in the private work.

Final assembly resume validates the complete public proof set before touching
its prior output, checks that any partial output still matches the failed
attempt's recorded inventory, and moves it to `failed-final-N` inside that work.
It preserves any owned receipt alongside it and reruns the real managed assembler,
audit, catalogs, knowledge, closure, models and final hard cap. Changed user files
are refused. Earlier-phase failures and unrecorded hard process termination are
preserved for inspection and require a new output path; they are not inferred
successful from leftover directories. No recovery option bypasses final checks.
