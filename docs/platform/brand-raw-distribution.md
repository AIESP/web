# Immutable brand asset distribution candidate

The optional resolver keeps model JSON, catalogs, geometry metadata and original
`artifacts` / `sourceArtifacts` declarations local. Selected generic-renderer
geometry and image bytes may come from the six AIESP brand repositories at exact
40-character commits. The source default remains local: `BRAND_ASSET_INDEX = null`
causes no index request. A mapped download failure is an explicit model error;
it does not try a mutable URL, another provider or a local fallback.

This is a candidate transport, not a claim that all assets or products have been
validated for remote distribution. Reference photographs, review downloads,
specialized legacy loaders, firmware and documents keep their local consumers.
An original complete local tree still works offline. A slim publication requires
network access to mapped objects; browser HTTP caching is not an offline bundle.

## Contract

`brand-assets.json` is a local schema-1 map keyed by paths relative to
`platform/assets/`. Its exact SHA-256 and byte length are compiled into the local
`brand-asset-config.js`. The index request internally appends `?sha256=<descriptor digest>` to avoid a stale CDN body after a config update; the descriptor path stays fixed. The index is at most 4 MiB / 8192 entries. Each entry
names a brand, pinned commit, permitted material object path, resource kind and
byte receipts. URLs are constructed only beneath
`https://raw.githubusercontent.com/AIESP/<brand>/<commit>/`; arbitrary URLs,
credentials, query strings, traversal and all redirects are refused.

Geometry has three distinct receipts:

- `source`: the actual logical container in this particular stage, including its
  compression mode. The unchanged stage model artifact hash must match it.
- `wire`: the actual immutable brand object delivered by Fetch, including its
  current supported compression mode.
- `decoded`: the original vertex and normal bytes, including negative zero.

The private preparation receipt additionally binds the original material source
container path, commit, SHA and length. Linux and macOS gzip headers can differ:
`prepare --transport committed` chooses a real distribution object by the original
material container plus decoded receipts, then verifies its bytes. It never
infers a wire object from a stage alias filename. `packed` creates new objects;
`source` reuses the exact original object already present in the pinned repo.

Every wire download is bounded while streaming and checked for exact SHA and
length. Geometry is also decoded and checked before use. Each container and
expanded geometry has the existing 64 MiB limit. Fetch's body is HTTP-decoded:
CDN `Content-Length` can describe HTTP compression and is only a header limit;
actual body length must equal the recorded wire length. A secure context is
required for SHA-256. Image Blobs retain their MIME type and object URLs are
revoked after decoding or cancellation. SVG textures must be self-contained.
The shared index has independent consumer cancellation; the last cancellation
abandons its fetch, and a later selection retries without a poisoned promise.
Successful transfer receipts retain metadata only, not unbounded byte caches.

## Reproducible publication

Use a fixed core checkout with pinned, assembled material inputs. Replace shell
placeholders with owned absolute paths; all outputs must be new directories.

```sh
# This succeeds only after every ordinary staging check succeeds. The capacity
# check alone is deferred, and the result is explicitly NOT_DEPLOYABLE.
node tools/stage-platform-pages.mjs web "$INTERMEDIATE" --brand-raw-intermediate
node tools/check-staged-model-assets.mjs web "$INTERMEDIATE" --allow-intermediate

# Prepare new lossless objects before a material commit exists.
node tools/brand-assets.mjs prepare --root . --source-web "$INTERMEDIATE" \
  --output "$EXPORT" --transport packed --model "$MODEL_DIRECTORY"
```

The export contains `payload/<brand>/distribution/v1/geometry/...` and a merged
`distribution/v1/manifest.json`. Its draft records every manifest preimage,
original material pin, logical stage transport, wire and expanded receipt. In a
separate owned material checkout, verify the brand HEAD equals that source pin,
its old distribution manifest equals the recorded preimage (or is absent), and
each payload equals its receipt. Copy only the listed distribution files; retain
all previous distribution objects. Commit these ordinary files. Do not rewrite
runtime/source manifests, original source artifacts or the core gitlink yet.

```sh
# commits.json maps each prepared brand to a real local 40hex material commit.
node tools/brand-assets.mjs bind-local --draft "$EXPORT/draft.json" \
  --materials-root "$MATERIAL_CHECKOUT_ROOT" --commits "$COMMITS_JSON" \
  --output "$PENDING"
```

`bind-local` reads the exact Git blobs, distribution manifest bindings and decoded
bytes. It emits a `PENDING_PUBLIC_VERIFICATION` envelope, which the runtime and
production assembler reject. An explicit local test adapter can use exact Git
bytes for a gate, but must identify that evidence as local, not actual raw.

The release order has a real external dependency: byte/privacy gate the material
objects, publish the immutable material commits, then perform public verification.
No mutable branch URL or fictional commit is permitted to break this dependency.

```sh
node tools/brand-assets.mjs verify-public --candidate "$PENDING" --output "$INDEX"
# Real public HEAD and bounded GET + wire/decoded checks produce PUBLIC_VERIFIED.
node tools/brand-assets.mjs assemble --source-web "$INTERMEDIATE" \
  --index "$INDEX" --output "$FINAL_PAGES"
node tools/check-staged-model-assets.mjs web "$FINAL_PAGES" --brand-index "$INDEX"
```

Production assembly requires the exact complete intermediate inventory and a
matching public receipt. It verifies model geometry/textures/reference aliases
against the original source, retains independent consumers, rebuilds the final
transport-aware adaptation audit and catalog-map audit row, validates knowledge
and catalog values/references, and counts every final byte against 1,000,000,000.
Only a successful final assembly removes the intermediate marker. An error
remains an error; a default stager budget failure is never treated as a completed
stage. Ordinary staging and its budget behavior are unchanged. The ordinary
checker rejects intermediate markers unless explicitly checking them.

For a later OS or a changed stage, run `prepare --transport committed --commits
"$COMMITS_JSON"` against that actual new intermediate, then bind and public-check
its new logical map. This keeps staged aliases independent of already committed
wire bytes. Prepared payload bytes alone are not deployed capacity savings.
The assembler's explicit `--capability-only true` adapter is restricted to a
non-intermediate demo tree and labels its receipt `CAPABILITY_ONLY_NOT_DEPLOYABLE`;
it is not the production assembly path.

After assembly, run the complete runtime/UI/fresh publication gate and then
publish core. Do not publish an intermediate directory or a pending envelope.
A publication receipt lists all removed and retained files; it makes no claim
that every asset is remote-ready. A failed final output must be discarded and
recreated at a new owned path before retrying.

## Integration boundaries

The candidate starts at core `e6977a60a28c5e2273d4c8bd27ea0b618b6bb609` with the
original native-photo and display-construction behavior. Two later independent
factory changes overlap that shared file: native-photo slope factor -2 to 0
(units -4 retained), and the inactive display inspection carrier. Integrate only
the reviewed imports / geometry / texture call-site hunks from this candidate;
compose those independent changes explicitly and rerun their coupled checks.
Never replace the entire shared factory file. This candidate does not push,
activate a pending index, adopt those behavior changes or claim product acceptance.
