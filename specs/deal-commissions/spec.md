# P3-03 — Deal commissions and agent shares

Status: Implemented locally — 2026-12-07. The original local database received the additive P3 migrations after a consistent backup and integrity check; deployment and production readiness remain pending.

## Goal

Record agency commission collection and each deal's agent entitlement/payment, with payment allowed only after full agency collection.

## Scope and exclusions

- In scope: explicit deals created from Won leads, one agent per deal, AED commission amounts, a fixed percentage share per deal, partial agency receipts, partial agent payments, correction history, authorized lists/details and summaries.
- Agreed: track both agency commission and agent share; agent payment is blocked until the agency receives the entire agreed commission. Collection never automatically records a payout.
- Admin/Manager manage records; Agents read only their own redacted commission records. One active deal per lead has retained void predecessors when correcting mistaken terms; percentage is entered explicitly for each deal and there is no default agent percentage configuration.
- Out of scope: money transfers, invoices, VAT/tax calculations, accounting integration, multiple agents/split pools, currencies other than AED, refunds, commission renegotiation after collection, client portal access and document uploads.

## Behavior and contracts

### Existing architecture and integration

The `Deal`, `DealSlot`, `CommissionEntry` and `DealMutationReceipt` models are implemented through an additive migration. Leads retain their `won` stage, optional property/assignee and optimistic `version`; property and lead money use integer fils with BigInt persistence. The feature module at `src/modules/deal-commissions/` follows the routes/controller/service/repository convention with serialized transactions and current-staff checks. The [backend-owned contract](contract.md) defines the implemented HTTP behavior; its OpenAPI slice is bundled and mirrored for frontend type generation.

- Won remains the existing pipeline/reporting signal. Changing a stage never silently creates a deal or a financial obligation. Admin/Manager explicitly create a deal from a Won lead; existing Won leads can be selected manually, with no backfill.
- Require an existing property and active staff agent (role Agent). Admin/Manager confirm actual property and agent; lead references are suggestions, not mandatory current ownership. Check `expectedLeadVersion` in the creation transaction.
- Snapshot lead label, property title, agent name, purpose, actual agreed sale price/total contractual rent, closing date, commission and share. Actual deal value and commission are separate; do not derive commission from the advertised property price or assume a standard industry rate.
- The recorded agent owns commission visibility independently of later lead reassignment. Changing lead stage, assignee or listing availability does not recalculate or delete historical financial records. Manager detail returns `currentLeadStage`; show a warning when it is not `won`, without blocking existing financial recording or inferring a financial reversal. Re-read it on refresh; it is not a historical snapshot or part of the deal's financial version.
- Admin/Manager can look up a lead's current/latest deal directly, including a void deal, without scanning the commission list. This lookup is denied to Agents even if they can access the lead; their financial access stays limited to their own deal records.

### Amounts and states

- Currency is AED. Transport money as integer fils, range 1–1,000,000,000,000 per positive amount; totals remain bounded by the agreed commission or entitlement. Persist money as BigInt and return bounded JSON numbers. Never calculate financial totals with binary floating-point currency values.
- Store `agentShareBps` as an integer 1–10,000 (0.01–100%). Compute agent entitlement once as `floor((commissionFils * agentShareBps + 5000) / 10000)` using integer arithmetic; reject a share that rounds to zero. Agency retained entitlement is commission minus agent entitlement. No percentage is silently assigned.
- Agency collection: `not_received` when receipts total zero, `partially_received` between zero and commission, `fully_received` when equal. Reject overcollection.
- Agent payment: `awaiting_collection` until fully received; then `ready_to_pay` at zero paid, `partially_paid` below entitlement, `fully_paid` at entitlement. Reject any payout before full collection or above the remaining entitlement. A partial receipt releases no agent payment.
- Example: commission 2,000,000 fils and share 5,000 bps produce 1,000,000 fils agent entitlement. A 1,000,000-fils receipt leaves the agent awaiting collection; the second receipt unlocks payment. Recording an agent payment remains a separate explicit action.
- Derive states/balances from active financial entries in the same transaction; clients cannot submit totals, computed entitlement, balances or status fields. Filtered summaries use exactly the same scope as list results, across all matching pages.

### Lifecycle, corrections and reliability

- Records are Deal (lead, property/agent references and snapshots, financial terms, version, creator/timestamps, optional unique predecessor deal and replacement reason), a lead-owned unique deal slot pointing to the current/latest deal, CommissionEntry (deal, `receipt`/`payout`, amount/date, reference/note, creator, optional void actor/time/reason), and feature-local mutation receipts for idempotency. Every deal in a replacement chain keeps the same immutable lead ID. The slot and unique predecessor prevent parallel initial deals or branching replacements.
- No destructive delete or cascading removal of financial history. Preserve recorded agent identity through staff deactivation. Restrict hard deletion of referenced staff/lead/property records; coordinate existing deletion APIs and return a documented conflict. Archival/deactivation stays available.
- Terms may be edited only before the first financial entry, even if an entry is later voided. After that, terms and agent are locked. Voiding an incorrect entry requires a reason and preserves it visibly; replacement is a new entry. Voids correct bookkeeping mistakes and do not assert a refund or transfer.
- A receipt cannot be voided if doing so would leave agency collection incomplete while any active payout remains. Correct erroneous payouts first, then erroneous receipts. This is not a workflow for reversing a real payment/refund; those cases are outside this slice.
- A deal can be marked `void` with a reason only when both active receipt and payout totals are zero. Keep its original terms, entries and audit history. Void deals reject financial writes and are excluded from active summaries by default; there is no unvoid or hard delete.
- To correct mistaken locked terms, Admin/Manager first void erroneous entries in the permitted order and void the empty deal, then explicitly create a replacement from that latest void deal. Require a correction reason, expected source deal/lead versions and fresh confirmed terms. The lead must currently be Won; keep its ID, but allow corrected property and active Agent. Do not copy entries, balances, eligibility or idempotency keys. The replacement starts uncollected/unpaid and requires its own full collection before any payout. This is correction of mistaken records, not renegotiation or transfer of real receipts/refunds.
- Create the successor, link its predecessor, advance the unique lead slot, increment the predecessor version and record audit events in one serialized transaction. A void deal can have at most one successor, and only the latest slot target can be replaced. Replay with the same submission returns the original successor; a competing replacement conflicts. Normal creation remains disallowed whenever the lead already has a slot, including after voiding. Managers can navigate the chain; Agents see only individual records assigned to them, without predecessor/successor IDs or replacement reasons for other agents.
- Each write includes a `submissionId` unique within the current staff actor's idempotency namespace; mutations after creation also include `expectedVersion`. Same actor/key/payload replay returns the original receipt without another entry; within that actor's namespace, key reuse for a different resource, operation or payload conflicts. Different actors have independent namespaces and may use the same UUID; current authorization and version/balance checks still apply to every new mutation. Evaluate valid replay before stale-version rejection, after current authorization. Store idempotency receipts atomically with writes; persist them for the lifetime of the deal.
- Serialize concurrent receipts/payouts/voids/term edits/replacements and verify current role, version and balances inside the transaction. Append allowlisted P3-04 audit events atomically; an audit failure rolls back the mutation. Do not expose note/reference/correction-reason contents in generic audit summaries or logs.
- No automatic retry after an uncertain response. Re-read current deal/history, then let the user decide; duplicate guards and idempotency remain mandatory.

### Access

Commission endpoints accept uppercase, lowercase or mixed-case UUIDs for resource lookups and idempotent replay. Opaque staff IDs retain their original casing.

- Admin/Manager: all deals, financial entries, summaries, edits and corrections. Recheck staff role inside writes.
- Agent: list/detail of deals where the recorded agent ID equals the live actor ID; only their entitlement amount, payout history and collection/payment states. Omit the share percentage as well as agency commission/value/receipt amounts, retained amount and manager notes/references: exposing both percentage and entitlement would reveal the agency commission by calculation. Managers retain the percentage view. Own totals contain entitled/paid/outstanding/eligible amounts only. Do not reveal other agents or full CRM lead details.
- An agent's existing assigned-lead permission does not confer commission-write or other agents' deal access. A former lead assignee who is not the recorded deal agent has no financial access.
- Public/client sessions have no access. Private reads use no-store. UUID guessing, aggregate filters and error responses must not reveal another agent's records.

## Acceptance criteria

- [x] Won alone creates no deal; Admin/Manager can explicitly create one active deal per lead with actual terms and snapshots.
- [x] Full collection is required for every payout; partial collection and concurrent requests cannot bypass it or overcollect/overpay.
- [x] Per-deal share and integer rounding produce stable entitlement; lead/property/staff changes do not rewrite history.
- [x] Terms lock, append-only corrections, void preconditions, stale-version conflicts and idempotent response recovery preserve balances and history.
- [x] Incorrect locked terms can be corrected through a single audited replacement of the latest void deal; previous terms/history remain intact, concurrent replacements cannot branch, and new balances start at zero.
- [x] Manager lead lookup finds the latest active or void deal; current lead-stage warning is supported by an explicit DTO field without changing financial eligibility.
- [x] Agents see only their own redacted records/summaries; public/client and unauthorized staff requests fail without disclosure.
- [x] New deal references cannot be removed through existing hard-delete paths; permitted archival/deactivation remains functional.
- [x] API/types, audit events, migration, both repository checks and desktop/mobile flows pass before P3-03 is checked off. The original local database migration is verified; deployment remains separate.

## Validation

Disposable SQLite and role-specific fixtures cover rounding boundaries, exact totals (including 9,011 near-maximum deals), partial/full collection, concurrent final receipts and payouts, correction order, replay after version change, payload conflicts, role revocation, reassignment and redaction. They cover the mistaken-terms recovery chain, replacement replay/races/rollback, zero successor balances, no cross-agent chain disclosure, authorized no-deal/active/void/replaced lookup and reopened-lead warnings. Fresh/populated migration tests and referential deletion conflicts pass. Backend `bun run check` passed lint, format, typecheck, build and 430 tests in 100 files; a focused HTTP regression also verified uppercase resource/submission UUID replay and entry voiding while preserving opaque staff-ID casing. The original local database received all five pending additive migrations; its pre-existing row fingerprints/counts were unchanged and `foreign_key_check` and `db:check` passed.

Fresh browser verification on 2026-12-07 passed all 12 commission scenarios in one desktop/mobile Chromium run. Direct browser checks verified applied agent names, rejection of year-zero date filters, valid future filter bounds, dialog focus and Escape dismissal. The final direct run had no browser console/page errors or Next.js runtime errors. Screenshots at 1440/768/390/320 and native 200% zoom were inspected. Tests used disposable data; full-row fingerprints confirmed the original business records remained unchanged. Browser evidence is retained in the frontend test checkout.

## Risks and rollout

The additive schema and APIs introduce no new library. Existing API contracts remain compatible except documented conflicts when attempting to hard-delete records referenced by financial history. Snapshot/locking deliberately trade flexible renegotiation for predictable v1 records. A consistent SQLite backup preceded applying all five pending additive migrations to the original local database; full-row hashes/counts for existing business tables were unchanged, and `foreign_key_check`/`db:check` passed. Rollback must preserve financial data. No production readiness, legal/accounting compliance or tax treatment is implied.
