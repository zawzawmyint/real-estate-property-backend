# 🧭 P3-03 Deal Commissions Implementation Plan

> **Goal:** Track agency commission collection and agent shares, allowing agent payment only after full agency collection.

---

## 🎯 Objective

Implement the agreed commission flow as a small financial-record feature alongside existing Won leads. Status: **Implemented locally — 2026-12-07**. See the [feature specification](../../../specs/deal-commissions/spec.md) and backend-owned contract for delivered behavior.

Both repositories use `feat/deal-commissions`. Existing uncommitted client-portal work was preserved with baseline snapshots on the new branches; no commit, push or merge was performed.

---

## 📦 Scope

**In scope**

- Explicit deal creation from Won leads; actual deal terms, one agent's percentage and fixed entitlement.
- Agency receipts, separately recorded agent payments, full-collection eligibility, partial amounts, authorized views and correction history.
- Additive migration, version/idempotency safeguards, audit events, generated contracts, responsive CRM UI and meaningful verification.

**Out of scope**

- Bank transfers, invoices, VAT/tax calculation, accounting integration, multi-agent splits, multiple currencies, real refunds and client-facing financial data.
- Commits, push and deployment. The original local database migration was separately authorized and applied after this plan's local implementation.

---

## ⚙️ Assumptions & Constraints

**Technical**

- Two independent repositories; Express owns persistence, permissions and financial rules. Next.js consumes backend DTOs. No new dependency planned.
- Existing `Lead.stage = won` is not a Deal. Keep existing pipeline/dashboard/performance semantics; do not backfill deals automatically.
- Reuse integer fils/BigInt, serialized transactions, current-staff checks, Server Actions and existing CRM primitives.
- Proposed defaults: one active deal per lead with retained void correction predecessors, one recorded Agent, AED, manually entered per-deal share, immutable terms after first entry and append-only correction history. These are explicit choices to review.

**Product / Business**

- **Agreed:** include agency commission and agent share; no agent payment before **full** commission collection. Collection does not mark payment completed.
- **Proposed:** Admin/Manager record finances; Agents read their own redacted records. No silent assumed commission rate or automatic deal creation on Won.
- Voids correct erroneous bookkeeping, not real cash refunds. Renegotiation after collection is outside this version.

**Dependencies**

- Review both repository specs and backend contract before product code. Validate audit extension and protected-reference deletion compatibility alongside the new model.
- Branch recommendation: `feat/deal-commissions` in both repositories after existing client-portal changes are committed/integrated. Both current working trees contain uncommitted client-portal work; do not switch, reset, auto-stash or include that work in a commission-only commit.
- Prefer branching from an integrated updated `main`. If intentionally based on an unmerged portal branch, document it as a stacked branch and target that base until integration. Isolated worktrees at execution time are an alternative, using a committed reviewed base.

---

## 🧩 Proposed Approach

- **Selected proposal:** a concrete Deal with receipt/payout entries. Directly adding commission fields to Lead would blur pipeline stage, collection and payout history; a general accounting ledger would exceed this slice. Existing Won behavior remains intact.
- **Backend files:** update `prisma/schema.prisma`, create an additive `prisma/migrations/<timestamp>_deal_commissions/` migration and `src/modules/deal-commissions/deal-commissions.{routes,controller,service,repository,schema,dto}.ts`. Mount in `src/app.ts`. Names are proposed implementation targets, not existing files.
- Service interface proposal: `createDealService(database)` exposes `list(actor, query)`, `detail(actor, id)`, `create(actor, input)`, `updateTerms(actor, id, input)`, `recordEntry(actor, id, kind, input)`, `voidEntry(actor, id, entryId, input)` and `voidDeal(actor, id, input)`, `byLead(actor, leadId)` and `replaceDeal(actor, id, input)`. Strict inputs/DTOs come from the backend contract. Services coordinate serialized transactions; repositories receive transaction clients for atomic version, idempotency, balance, replacement-slot and audit updates.
- Extend existing `src/modules/audit-log/` allowlists, DTO/filter contracts and coverage for deal/entry events. Update existing deletion guards and contracts for referenced lead/property/staff records. Preserve historical snapshots and avoid cascading financial deletion.
- **Frontend files (companion repository):** create thin routes under `src/app/(staff)/crm/commissions/` and feature-owned reads, actions, types, fields, list/detail and entry forms under `src/features/deal-commissions/`. Update `src/components/layout/workspace-navigation.tsx` and `src/features/leads/crm/lead-detail.tsx`. Add only components serving these screens; reuse shared forms/table/pagination/alerts.
- **Contracts:** proposed `/api/v1/staff/deals` list/create, `/:id` read/terms update, `/:id/receipts`, `/:id/payouts`, `/:id/entries/:entryId/void`, `/:id/void`, `/:id/replacement`, and Admin/Manager-only `/by-lead/:leadId`. Manager detail includes live `currentLeadStage`; Agents receive neither that field nor replacement-chain metadata. Creation includes `expectedLeadVersion`; later mutations use `expectedVersion`; all use `submissionId`. Agent DTOs omit manager-only data at the backend.
- Money is integer fils; share is integer basis points. Calculate entitlement with integer half-up rounding. Agency collection and agent payment states are derived, never submitted. Summary money uses decimal fils strings for safe aggregation across deals.
- During implementation create backend `docs/api/deal-commissions.openapi.yaml`, update the API bundle, mirror contract/snapshot under frontend `docs/contracts/`, and generate frontend `src/lib/api/generated/deal-commissions.d.ts` via existing scripts. Do not hand-maintain duplicate business types.

---

## 🚀 Execution Plan

1. **Review and isolate** — _(role: fullstack)_ — Review proposed defaults/contract, resolve existing branch delivery and select a clean committed base for `feat/deal-commissions`. Output: a reviewed scope and isolated implementation branches, preserving current work.
2. **Model and creation** — _(role: backend)_ — First add failing eligibility/unique-lead/rounding tests. Implement Deal, entry and idempotency persistence, fresh/populated migration tests and explicit Won-lead creation/detail, unique lead slot and exact latest-deal lookup including void records. Verify actual value differs safely from listing price, agent snapshot survives reassignment, and Won alone creates no record. Output: a tested creation slice and protected references.
3. **Financial lifecycle and authorization** — _(role: backend)_ — First test the AED 20,000/50% case, receipt/payout limits, concurrent final requests, exact rounding, role changes and Agent DTO redaction. Implement transactional receipts/payouts, term lock, corrections, voids, audited replacement chains and idempotent replay. A replacement requires the latest void source, zero active balances, a reason and fresh Won-lead/terms validation; retain old terms/history and start successor balances at zero. Test replay and concurrent replacement against the unique lead slot/predecessor. Add filtered lists/summaries with stable pagination and exact scope. Output: full proposed backend behavior with no overcollection/overpayment and no hidden financial disclosure.
4. **Audit and API compatibility** — _(role: backend)_ — Add failing audit rollback and referenced-record deletion tests; implement allowlisted atomic events and explicit deletion conflicts. Preserve existing lead-stage/reporting behavior. Publish the OpenAPI slice and updated deletion/audit contracts, then regenerate frontend mirrors/types. Output: API parity and integration contracts for the UI.
5. **Manager and Agent screens** — _(role: frontend)_ — Build Won-lead entry, commission list/detail and role-specific summaries using shared CRM primitives. Implement strict AED/share fields, closing/entry dates, term preview, receipt/payment forms, correction confirmation, corrected-deal form and linked Manager history. Use the authorized lead lookup for Record/View deal; handle lookup failure explicitly. Display the non-Won warning from `currentLeadStage` without changing financial eligibility. Bind mutations to rendered staff identity; include live role, version and submission handling. Output: accessible desktop/mobile flows with loading/empty/error/conflict/uncertain states and explicit full-collection guidance.
6. **Integration and recovery** — _(role: fullstack)_ — Exercise disposable SQLite fixtures through real browser sessions: create, partial/full collection, partial/full payout, correction order, mistaken-term replacement with zero new balances and retained history, concurrent replacement, latest active/void lookup, reopened-lead warning, Agent isolation, lead reassignment, duplicate response recovery and cross-tab account switch. Verify existing deletion recovery, Won reporting, layouts at 320/390/768/1440, keyboard and native 200% zoom; inspect Next DevTools errors while the affected page is open. Output: recorded acceptance evidence and fixed findings.
7. **Quality and reconciliation** — _(role: fullstack)_ — Run both `bun run check` gates; run backend `bun run db:check` against a disposable database and frontend focused `bun run test:e2e` commission plus affected lead/audit suites. Review correctness/financial boundaries, reconcile docs through the spec-updater subagent, inspect its diff, then synchronize roadmap evidence frontend-first. Check P3-03 only after complete acceptance. Output: a reviewable delivery with commands/results and any limitations; commits/push/deployment remain separately authorized.

---

## ✅ Acceptance Criteria

**Functional**

- [x] Manager/Admin creates one deal from a Won lead with actual terms; stage changes alone produce no financial write.
- [x] AED 20,000 commission at 50% gives AED 10,000 agent entitlement; half collection blocks payment, full collection unlocks it, explicit payout reduces outstanding balance.
- [x] Partial amounts, correction ordering, term locking, empty-deal void and immutable history follow the backend spec.
- [x] Mistaken locked terms recover through one audited successor of the latest void deal; history is retained and new balances are zero. Exact lead lookup and current-stage warnings work without changing financial eligibility.
- [x] Agent list/detail/summary show only their recorded deals and redacted financial fields; managers have agency-wide access.
- [x] Reassignment, listing changes, staff deactivation and protected deletion do not corrupt historical records or transfer commission ownership.

**Non-functional** (performance, security, accessibility, reliability)

- [x] Integer arithmetic, bounded details, overflow-safe summaries, concurrency, versioning and idempotency preserve all balances.
- [x] Live role/identity checks, private no-store reads and safe errors prevent cross-role/cross-account disclosure or stale-tab writes.
- [x] Responsive layouts, keyboard, 200% zoom, duplicate suppression and uncertain-result recovery pass meaningful browser checks.
- [x] Audit events are atomic; migration rehearsal, API parity, both quality gates, cross-repository smoke and documentation reconciliation pass.

---

## 🧪 Validation Plan

**Manual tests**

- Run the full example as Manager/Admin; inspect receipt versus payment wording and blocked-payment explanation. Verify Agent's own view contains no manager-only fields and another Agent cannot open it.
- Review correction/void history, dated entries, conflicts and preserved form values, empty/error states, narrow layouts, keyboard and zoom. Confirm marking Won still behaves as before.

**Automated tests**

- Backend proposed suites: `tests/deal-commissions.test.ts`, `tests/deal-commissions-boundary.test.ts`, `tests/deal-commissions-concurrency.test.ts`, `tests/deal-commissions-migration.test.ts`, `tests/deal-commissions-contract.test.ts`; meaningful tests first, then minimum implementation.
- Cover half-up share rounding and zero-rounded rejection; bounded/overflow-safe summaries; partial/full receipts; simultaneous final collection/payout; replay after version changes; altered-payload keys; role revocation; cross-deal entry IDs; receipt-void/payout constraints; protected deletion and audit rollback. Include replacement races/replay/rollback, cross-agent chain redaction, no copied balances, lead lookup none/active/void/replaced/outage states, and stage-warning refresh. Test purpose/date validation and no pipeline-triggered financial side effects.
- Frontend proposed suites: `tests/unit/deal-commissions.test.ts`, `tests/unit/deal-commissions-actions.test.ts`, `tests/e2e/deal-commissions.spec.ts`. Cover parsing, redaction, rendered-account mismatch, duplicate clicks, lost responses, stale versions and complete desktop/mobile flows.
- Actual results: backend full check passed 430 tests in 100 files and `db:check`; frontend full check passed API parity, lint, format, typecheck, 502 tests in 70 files and build. The earlier focused commission suite passed 10/10 after the tablet repair, with 1440/768/390/320 and native-zoom evidence. A later 12-case desktop/mobile matrix had ten passes; its two failures were an ambiguous test selector, and the corrected stale-edit cases passed in a focused desktop/mobile replay. A consistent backup preceded applying all five pending additive migrations to the original local database; recorded existing-row fingerprints/counts were unchanged, `foreign_key_check` and `db:check` passed, and the normal backend/frontend servers were restarted and health-checked.

**Rollback / mitigation**

- Use additive migrations and a backup. Roll back application exposure while preserving new financial tables/entries; do not drop recorded money history to undo deployment. Do not apply migrations to the normal local or production database as part of this documentation task.

---

## ⚠️ Risks & Open Questions

**Risks**

- **Risk:** Financial state is inferred from Won or listing price — _Mitigation:_ explicit deal confirmation and actual terms; existing reports retain lead-based definitions.
- **Risk:** Concurrent/repeated requests overpay or duplicate receipts — _Mitigation:_ serialized balance checks, current authorization, versioning, persistent idempotency and failure-injection tests.
- **Risk:** Corrections erase history or undo real payments accidentally — _Mitigation:_ immutable entries, reasoned voids, correction constraints and explicit exclusion of real refund processing.
- **Risk:** Client-portal changes contaminate the next feature branch — _Mitigation:_ finish/isolate existing work before creating commission implementation branches; no reset or silent stash.

**Open questions** _(blockers for implementation)_

- None for the implemented local slice. Original-local-database activation is verified; production activation remains separate.
