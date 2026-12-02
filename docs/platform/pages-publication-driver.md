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
