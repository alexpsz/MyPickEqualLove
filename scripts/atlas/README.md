# Atlas public Event projection (E1)

This directory owns the E1 source decision receipt and deterministic projector.
The three `src/projects/*/live-experiences.json` files retain the original
Event/Performance/setlist identities. `src/projects/live-events.json` is the shared
historical Event/Performance catalog, including multi-group events and explicit
year coverage gaps. Missing setlists do not prevent catalog admission. The matching
`songs.json` files are read only to close namespaced song references.

Historical catalog publication requires an explicit `historicalCatalog` receipt
binding. Commit source and contract changes first, then run
`node scripts/atlas/bind-historical-source.mjs <full-source-commit>` followed by the
generator. The binding command checks HEAD ancestry and exact committed bytes;
it does not approve new legacy seed facts. Receipt and generated outputs belong
in a subsequent commit. After a cherry-pick, bind to the receiving repository's
actual source commit before generating again; the original SHA is not portable.

## Commands

Run these from the repository root:

```text
node --test scripts/atlas/public-event-projection.test.mjs
node scripts/atlas/generate-public-event-projection.mjs
node scripts/atlas/check-public-event-projection.mjs
```

## Official Live discovery

The discovery crawler uses Node 22 built-ins on Windows and Linux. It needs no
PowerShell, Python, npm installation, credentials, or browser session:

```text
node scripts/atlas/official-live-crawler.mjs schedule --site equal-love --from-year 2026 --to-year 2026 --month 10
node scripts/atlas/official-live-crawler.mjs news --site equal-love
node scripts/atlas/official-live-crawler.mjs details --site equal-love
node --test scripts/atlas/official-live-crawler.test.mjs
```

Omitting `--site` selects all three groups. Schedule defaults to each group's
first year through the current UTC year and all twelve months; specify a bounded
date range for a smoke check. NEWS follows links until a recognized terminal
page. `--max-pages` (default 300) is a safety limit: reaching it with another page
remaining is an incomplete run with a nonzero exit, not a complete partial list.
An empty initial page, changed list structure, or repeated page also fails.
NEWS terminal reasons distinguish a last populated page, an explicit empty state,
and an empty known list reached after populated pages.

Output defaults to ignored `memory/live-census`. `--output-dir` can select a
subdirectory there or an explicit temporary directory outside this repository.
Other repository destinations and symlink/junction paths are refused. Details
read `--input-dir` (default `memory/live-census`) and default their output there.
Keep bounded smoke output separate from the full census. The existing
`<site>-schedule.json`, `<site>-news.json`, and `details/<URL-key>.json` shapes
remain compatible with the review tools; collection files are always arrays.
The JSON files remain internal discovery evidence and never update source
catalogs, approval receipts, or the trusted runtime projection.

Each run writes `official-live-crawler-<mode>.manifest.json` with its exact scope,
request status, completion/termination reason, published files and failures.
Network or parsing failure prevents all fetched data from that run replacing
previous collections. Files are individually written through an atomic rename;
the manifest records any filesystem publication error. One output directory
permits only one writer. A leftover lock after a killed process requires checking
that no crawler is running before removing that lock.

Detail records retain `sourceUrl` and `text` and add `fetchedAt` and
`contentSha256`. A matching hash and timestamp within `--max-age-hours` (default 168) permit reuse; legacy, future-dated, modified, or expired records are fetched
again. `--refresh` forces a request, and `--max-age-hours 0` disables reuse. A
refresh failure is reported even when old text remains available. Use
`--schedule-only` or `--pending-linked-news` for the corresponding legacy inputs;
`--url https://equal-love.jp/news/detail/123` selects a single official detail URL
for a bounded check. Input URLs and redirects must preserve the official source.

Requests have a 30-second timeout and at most three attempts by default, adjusted
with `--timeout-ms` and `--attempts`. Only transient network errors, HTTP 429 and
selected 5xx responses retry; HTTP 403 fails immediately. No alternative user
agents, proxies or challenge bypass are used. A successful local request does not
establish cloud-host network access or completeness beyond the manifest's scope.
The three existing `.ps1` commands remain thin wrappers, preserve their original
parameters and propagate the Node process's exit status.

`generate` writes the final artifact atomically only after the receipt, pinned
source bytes, pinned C0 contract bytes, strict source shape, counts, dates,
timezone/lifecycle metadata, and song references all pass in memory. The
receipt paths are fixed allowlists. Its `sourceCommit` must be a real Git commit,
must be an ancestor of the audited `HEAD`,
and every audited Event source, C0 contract, and approval-evidence blob at that
commit must be byte-identical to both the receipt hash and current file. Each
song catalog is instead bound through a canonical projection of only the
currently referenced `{ id, titleJa }` records, checked against both the current
file and the receipt commit. Unreferenced songs, catalog order, and unconsumed
release metadata therefore do not require a new Atlas approval. Reads
validate every existing component from the repository root through each fixed
receipt, source, songs, contract, or approval-evidence file with `lstat` and its
expected `realpath`. A symlink, junction, or redirected component is rejected
before reading even when it targets a same-byte file inside the repository.

All fixed inputs are captured once. The receipt source commit must exist and be
an ancestor of readable `HEAD`; every receipt binding must pass physical-path,
hash, and Git-blob checks; and every fixed JSON input must parse before any
repository TypeScript is transpiled or imported. Every referenced-song
projection must also match before contract execution. The C0 baseline, publication
authority, and C0 projection parser consume only this verified in-memory byte
snapshot, and no loader performs a second filesystem read.

The generated artifact path has a stronger physical-chain rule: every existing
component from the repository root through
`apps/atlas/src/generated/public-atlas-projection.v1.json` is inspected with
`lstat` and `realpath` and must be the fixed physical component, never a
symlink, junction, or other redirecting path. Generate checks before and after
directory creation and before rename; check rejects the chain before reading.

The historical trust root is the actual exported
`ATLAS_C0_BASELINE_RECEIPT`, not the E1 receipt's copy of its totals. E1 loads
that TypeScript constant, requires its commit to be an ancestor of both the
current source commit and `HEAD`, reads the three historical source blobs from
Git, and re-derives their byte hashes, IDs, counts, and setlist order ranges.
It also canonical-deep-compares each historical source with the current source,
preserving array order and every protected fact. Only the exact
`Event.publicAtlasEvidence` and
`Performance.provenance.excludedEntries` evidence paths are removed from both
sides. Event/Performance identity, labels, dates, venue, membership/order,
setlist order/song IDs, and the ID/Japanese title of every referenced song
remain protected; a first-difference path is reported on drift.
CI integration therefore needs complete Git history (`checkout` with
`fetch-depth: 0`, or an explicit fetch of every receipt commit); this E1 package
does not change the shared workflow.

A HOLD, withdrawal, source drift, or schema failure invalidates an
existing artifact and exits nonzero. `check` performs the same audit without
writing; it exits nonzero for HOLD/withdrawal, missing or changed
inputs, an absent artifact, a hand-edited artifact, or a C0 schema change. Both
commands accept only the exact repository-relative generated-artifact path; an
arbitrary caller path is never read, removed, or written.

The current receipt is GO for all three bounded seeds. Each approval is bound
to an exact source blob, the minimal referenced-song projection, configured
authority, maintenance owner, and active withdrawal state. Any later HOLD,
withdrawal, source drift, or referenced-song ID/title drift
invalidates the generated projection.

## Deterministic revisions and hash

`sourceRevision` is `sha256:` plus the SHA-256 of canonical UTF-8 JSON for the
versioned receipt input: source commit, historical baseline, ordered C0 contract
hashes, and ordered seed decisions/source hashes/referenced-song projection
hashes. Canonical JSON sorts object keys recursively and preserves array order.
It contains no clock value.

`artifactHash` is `sha256:` plus the SHA-256 of the projection's canonical UTF-8
payload after removing `artifactHash`. The stored artifact is the recursively
key-sorted projection, formatted with two spaces and one final newline, so
identical inputs produce byte-identical output.

For a future GO, every Event in a seed must carry one `publicAtlasEvidence`
object with explicit `asOf`, `lastVerifiedAt`, IANA `timezone`, public
`lifecycle`, refresh policy, and maintenance owner. Evidence dates must satisfy
`asOf <= lastVerifiedAt <= auditDate`; invalid, reversed, or future dates remain
hard failures. After `lastVerifiedAt + staleAfterDays`, the audit emits a
`MAINTENANCE_DUE` warning with the source path, verification and audit dates,
lifecycle, refresh cadence, and owner. Time passing alone does not invalidate
previously approved facts or block publication. Lifecycle and cadence provide
maintenance context; neither changes the warning threshold.
That metadata covers the Event and its child Performances; each Performance date
must be an exact member of the parent Event's evidence dates.

`auditWorkspace`, `checkProjection`, and `generateProjection` return these
reminders in `warnings`, separately from blocking `errors`. The generate/check
CLIs include warnings in their JSON, and `verify:publication-state` prints each
warning before reporting the current GO/HOLD result. Warnings never enter the
generated artifact, `sourceRevision`, or `artifactHash`; no evidence date is
rewritten by an audit. Actual source changes, invalidation, withdrawal, approval
failures, and all existing schema, Git/blob/hash, reference, and artifact checks
remain blocking. The supplemental historical catalog keeps its separate census
cutoff and committed-byte validation; it has no rolling review deadline.

Governance owners and signers use the canonical `principal:` grammar from the
fixed publication-authority contract; approval authorities use its canonical
`authority:` grammar. Refresh cadence is one of `on-source-change`, `daily`,
`weekly`, or `monthly`; `staleAfterDays` is in `1..365`; invalidation and
withdrawal actions are exactly `HOLD`. Approval timestamps are real canonical
UTC instants with seconds and optional three-digit milliseconds, so calendar
normalization cannot turn an invalid date into approval evidence. A claim gate
can be GO only when every Event and Performance has at least one valid HTTPS
source URL and is not `unverified`.

Setlist coverage uses structured `excludedEntries` only. Numeric source-order
gaps must be closed by unique `sourceOrder` exclusions; an unnumbered entry may
use one unique `beforeSourceOrder` that targets an included order. Each exclusion
must contain exactly one of those position fields. Source-note prose is never
parsed as coverage evidence.

A receipt GO must cite exact, resolving `repoPath#JSON-pointer` references for
every gate. Source-use approval can only point to the seed's fixed independent
approval record under `scripts/atlas/evidence/`; that versioned record binds the
fixed site and `atlas-public-seed-v1` scope, exact source and songs paths and
the source SHA-256 plus referenced-song projection SHA-256,
`approvalAuthorityId`, explicit `approverId`,
`maintenanceOwnerId`, approval time, and active/withdrawn status. The approver
must be a member of the coordinator-owned
`ATLAS_PUBLICATION_AUTHORITY_CONTRACT`, as decided only by its exported
`isConfiguredAtlasPublicationApprover`; it must differ from the maintenance
owner. The authority contract itself is a fixed receipt/hash/Git-blob binding,
and neither receipt nor approval can supply a substitute roster. The production
roster contains only the explicitly authorized Atlas product-owner role. An
approval is also included in the receipt evidence-file hashes and source Git commit, so an old
approval cannot authorize revised source bytes or a changed referenced-song
projection. Adding real approval or public-source metadata requires a reviewed
repository evidence change; the projector never infers permission from route
publication or verification status.

Projection shape validation is performed by the actual pinned C0
`parsePublicAtlasProjection` implementation, loaded with the repository's
existing TypeScript runtime. E1 adds only deterministic byte and canonical
artifact-hash checks around that contract.
