# 🧭 P3-01 Client Portal Implementation Plan

> **Goal:** Deliver verified client accounts, persistent saved properties and invitation-linked, read-only viewing appointments.

---

## 🎯 Objective

Give property seekers a simple place to keep a shortlist and see appointments arranged by staff. This is now a delivery record as well as the historical implementation plan; read the [repository-local specification](../../../specs/client-portal/spec.md) and [backend-owned contract](../../../specs/client-portal/contract.md).

**Delivery record:** The planned slice was implemented and verified locally on 2026-11-30. It includes isolated client Better Auth identity/session/cookie/signing configuration; verification, reset and invitation email flows; saved properties; explicit lead invitation/link/revocation/unlink controls; and read-only linked-lead appointments. No dependency was added. Backend `bun run check` passed 417 tests in 96 files with lint, formatting, TypeScript and build; fresh/populated disposable migrations and `bun run db:check` passed. Frontend `bun run check` passed API parity, lint, formatting, generated types/type check, 487 tests in 67 files and production Webpack build. Focused browser coverage passed 15 cases with three intentional mobile-duplicate skips (all eight portal cases), including 320/390/768/1440 layouts, native 200% zoom and a clean active-page runtime inspection. The earlier 102-case browser attempt is not represented as clean: six failures each have a passing focused replay. Normal-database migration, live SMTP/provider inbox verification, deployment, commit and push were not performed. Production still needs shared ingress/mail limiting, a provider-budget allocation, a planned database migration/backup and controlled-recipient delivery verification. The execution-plan checkboxes below preserve their pre-delivery planning state, including intentionally uncompleted commit/deployment steps; the verified feature specification and this delivery record are authoritative for completed behavior and evidence.

---

## 📦 Scope

**In scope**

- Public name/email/password signup, email verification, client login/logout and password recovery.
- Save/remove public properties; upcoming/history viewing lists with property, Dubai date/time and status.
- Agent invitations from assigned leads; Manager/Admin invitations from any lead; matching verified-email acceptance; pending-invite revocation and Manager/Admin unlink recovery.

**Out of scope**

- Client appointment mutations, messaging, documents, commissions, localization, contact/profile editing, automatic lead matching or inquiry linking.
- Dependency upgrades, normal-database migration, live SMTP/provider inbox activation, deployment, commit and push. P3-01 is verified locally; these operational steps remain separate.

---

## ⚙️ Assumptions & Constraints

**Technical**

- Independent frontend/backend repositories; no root package or cross-repository source imports. Express owns persistence, resource authorization and the API contract.
- Reuse installed Better Auth 1.7.12, Prisma/SQLite, existing SMTP sender, frontend form/UI conventions and API generation. No new package was added. Context7 returned nearest-version 1.7.15 documentation; installed 1.7.12 source/types were verified for the implemented options.
- Implemented defaults: distinct client-auth instance/tables/secret/cookies; eight-hour sessions; name 1–120, email <=254, password 12–128; verification one hour, reset 30 minutes, invite seven days; 200 saves; page size 20/default, 50/max. Password whitespace is preserved.
- Every task includes the spec's no-store, live-session, Origin, strict input, token redaction and response allowlist requirements. No auto-retry of uncertain invitation/mail operations.

**Product / Business**

- The delivered scope is free registration, verified email/password, saved properties, invitations and read-only appointments; the numeric and lifecycle defaults above are implemented for this local slice.
- Registration/save does not create a lead. All CRM links require invitation. Accepted links survive reassignment/contact edits; pending invites bind to current lead version and email. One client may link many leads, one lead at most one client.
- Viewing visibility includes existing/future appointments on linked leads; internal lead data and viewing feedback are excluded. Staff continue managing appointments.

**Dependencies**

- Earlier roadmap live-release gates remain unchanged.
- Production activation requires reliable SMTP, a shared portal-mail budget below provider allowance, trusted ingress/shared limits, a planned normal-database migration/backup, controlled-recipient verification and an operational owner. The transport remains separate from the business-email queue/ledger.

---

## 🧩 Proposed Approach

**Architecture and data flow**

- Client auth is isolated from staff auth, preserving native Better Auth protocol. Frontend server reads and Server Actions call Express with only the appropriate realm's credentials.
- Saved-property rows connect client/property IDs. Invitation acceptance atomically connects client/lead IDs. Viewing reads join existing appointments through current links and return a new minimal DTO; no copied appointments or generic sharing framework.
- Portal mail adapter reuses existing SMTP transport/config; handles verification/reset/invite send failures and rate limits. Persist invite digests and staged lifecycle state, never raw tokens. Activate a candidate only after SMTP acceptance and context recheck, without holding a transaction over SMTP.

**File ownership and responsibilities**

Paths below are proposed new files unless explicitly described as existing. Backend-prefixed paths belong to the independent backend checkout; frontend-prefixed paths belong to the frontend checkout.

- Existing backend `prisma/schema.prisma`, `src/app.ts`, `src/server.ts`, `src/config/env.ts`: additive client models, dependency wiring, feature switch and validated configuration.
- Proposed backend `src/modules/client-auth/client-auth.ts`, `client-auth.routes.ts`, `client-auth.middleware.ts`, `client-auth.mail.ts`: native client identity, route allowlist, live verified guard, bounded account mail.
- Proposed backend `src/modules/client-portal/client-portal.routes.ts`, `client-portal.controller.ts`, `client-portal.service.ts`, `client-portal.repository.ts`, `client-portal.schema.ts`, `client-portal.dto.ts`, `client-invitations.service.ts`: explicit routes -> controller -> service -> repository, save/viewing queries, invitation transactions and DTO redaction. Add files only with actual behavior.
- Existing backend `src/modules/leads/leads.service.ts` and repository: coordinate current lead version/contact/assignment checks where needed; do not change existing ownership/public inquiry behavior or automatically create links.
- Proposed backend `tests/client-auth.test.ts`, `tests/client-portal-saves.test.ts`, `tests/client-portal-invitations.test.ts`, `tests/client-portal-viewings.test.ts`, `tests/client-portal-migration.test.ts`: focused integration, race/privacy and migration acceptance.
- Proposed frontend `src/features/client-portal/` with `data/`, `auth/`, `saved/`, `viewings/`, `invitations/`: concrete native-auth client/server session, business input/transport/Server Actions, forms and page/result components. Do not pre-create empty directories.
- Proposed frontend `src/app/(public)/portal/` entries for login/register/verify-email/forgot-password/reset-password, saved-properties, viewings and invitations/accept. Auth pages must remain outside any layout guard for protected portal pages; use a nested route group/layout for saved/viewing pages. Keep route entries thin.
- Existing frontend `src/features/properties/public/` and CRM lead-detail composition in `src/features/leads/`: add valid Save button placement and scoped invitation/link controls. Inspect actual caller/component paths before editing; preserve shared public cards and staff forms.
- Existing frontend `scripts/generate-api.mjs`: include proposed backend-owned `client-portal` OpenAPI snapshot. New proposed frontend `tests/unit/client-portal.test.ts` and `tests/e2e/client-portal.spec.ts`: client/UI contract tests and two-repository captured-SMTP flows.
- Draft specs: [local spec](../../../specs/client-portal/spec.md) and [backend-owned contract](../../../specs/client-portal/contract.md). Frontend contract snapshots are future implementation artifacts.

**API and data contracts**

- Implemented native `/api/v1/client-auth/*`; business GET/PUT/DELETE `/api/v1/client/saved-properties[/propertyId]`, bounded IDs-only `GET /api/v1/client/saved-properties/state`, GET `/api/v1/client/viewings`, POST `/api/v1/client/invitations/accept`; and staff lead client-portal status, invitation create/revoke and link-delete routes. Exact request/response/status definitions live in the backend contract.
- Backend OpenAPI, the frontend contract mirror/snapshot and generated declarations are implemented; existing staff/public contracts remain compatible.
- Review focus assigned to tasks below: same-email staff/client identities (1), hidden/deleted listings and save-limit races (2), changed ownership/email and concurrent invite claims (3), private viewing field leakage (4), and lost mail/network responses plus unsafe return paths (5).

---

## 🚀 Execution Plan

1. **Isolate verified client identity** — _(role: backend)_ — native email/password account flow without staff access changes.
   - [ ] Verify installed Better Auth model mapping, verification/reset token semantics and route names; reconcile draft contract if required. Inspect existing auth and email sender/config; record compatibility rather than upgrading packages.
   - [ ] Add failing `tests/client-auth.test.ts` cases for signup/verify/login/logout/reset, expired/replayed links, unverified business access, fixed callbacks, generic account responses, mail failure/resend and rate limits. Include same-email independent staff/client accounts and rejected cross-realm cookies.
   - [ ] Run `bun run test -- tests/client-auth.test.ts`; confirm failure is the missing client behavior, not a fixture error.
   - [ ] Add isolated auth models plus lifecycle/config/wiring, mail adapter and guard. Native auth produces verified client identity `{ id, email }`; client business services must receive this server-derived identity. Fail closed when feature/config is unavailable. Confirm shutdown closes owned sender resources.
   - [ ] Rerun the focused test, `bun run typecheck` and existing staff-auth tests; expect all pass. Review and commit this independently testable slice only when implementation is authorized.
2. **Persist saved properties** — _(role: backend)_ — client-only, idempotent shortlist API.
   - [ ] Add failing `tests/client-portal-saves.test.ts` cases for two-client isolation, repeated PUT/DELETE, save count/pagination order, unknown inputs, hidden/unavailable/deleted property DTOs and concurrent inserts at the 200-save bound.
   - [ ] Run `bun run test -- tests/client-portal-saves.test.ts`; confirm behavior failures.
   - [ ] Implement relation/migration and saved routes/service/repository/DTO under client-portal. Consume Task 1's live verified identity; produce the contract's `{ items, page, pageSize, total }` listing and idempotent write responses. New saves require public eligibility; unavailable reads reveal no property details.
   - [ ] Rerun focused tests and typecheck; expect all pass. Review and commit the slice.
3. **Link CRM leads through invitations** — _(role: backend)_ — explicit, recoverable client access grants.
   - [ ] Add failing `tests/client-portal-invitations.test.ts` cases for assigned-agent versus Manager/Admin access, absent email, lead version conflicts, disabled/reassigned issuer, email/version changes, expiry, wrong verified account, supersession/revocation, staged/send-failed invites, concurrent acceptance and same-client safe replay.
   - [ ] Add acceptance/unlink races, old-token non-resurrection, and Manager/Admin-only unlink tests. Assert invitation GET never links and no token is present in logs/status DTOs. Run the focused file and confirm expected failures.
   - [ ] Implement invitation/link relations, staged send lifecycle, status/create/revoke/accept/unlink handlers and transactions. Consume Task 1 identity and existing staff resource checks; produce a unique live client/lead link. Keep CRM contacts and appointment records unchanged.
   - [ ] Rerun focused tests and existing lead permission/reassignment tests; expect pass. Review and commit the slice.
4. **Project read-only appointments** — _(role: backend)_ — safe viewing lists and published contract.
   - [ ] Add failing `tests/client-portal-viewings.test.ts` cases for zero/multiple linked leads, all statuses, upcoming/history boundary/pagination, current CRM updates, hidden properties, cross-client access, unlink and rejected client calls to staff mutations.
   - [ ] Assert exact DTO keys and absence of feedback, lead IDs/contacts, staff notes/tasks and private owner fields. Run focused tests and confirm behavior failures.
   - [ ] Implement join-based read query with existing snapshot title/location and nullable public URL. Consume Task 3 links; produce only the contract DTO. Add OpenAPI, validate root references and generate frontend snapshots/types without hand-written duplicate business types.
   - [ ] Rerun viewing/privacy tests, API validation and frontend `bun run api:check`; expect pass. Review and commit corresponding contract changes separately in each repository.
5. **Deliver the small portal and invitation UI** — _(role: fullstack)_ — complete client and staff workflows.
   - [ ] Add focused frontend unit tests for safe return paths, native auth error mapping, invitation fragment capture/clearing, reset/verification states, availability and Dubai display. Add captured-SMTP `tests/e2e/client-portal.spec.ts` before implementing the corresponding UI.
   - [ ] Verify tests fail for absent routes/controls. Build thin public portal entries, isolated auth transport/forms, protected result regions, saved cards/controls, appointment tabs and CRM invitation panel. Consume generated Task 4 types; keep client native auth separate from Server Action business writes.
   - [ ] Cover registration without a lead, wrong-email acceptance, reopening invitation after login/verification, two-client privacy, expired/superseded tokens, safe replay after lost response, send failure, save retry reconciliation, reset session revocation and staff/client coexistence. No appointment mutation UI or automatic inquiry link.
   - [ ] Run `bun run test -- tests/unit/client-portal.test.ts` and `bun run test:e2e -- tests/e2e/client-portal.spec.ts` with isolated backend at 4311; expect pass. Review 320/390/768/1440px, keyboard and native 200% zoom. Inspect expected checkout and authenticated pages with next-devtools; resolve errors before committing.
6. **Verify, reconcile and prepare rollout** — _(role: fullstack)_ — evidence for acceptance, with activation remaining separate.
   - [ ] Add/run `tests/client-portal-migration.test.ts` for fresh/populated upgrades and retained staff/business rows; run backend `bun run check` and disposable `bun run db:check`.
   - [ ] Run frontend `bun run check`, focused browser suite and affected public/property/CRM/auth browser regressions; stop only an owned dev server before production build. Verify direct client/staff API isolation in integration, not merely hidden buttons.
   - [ ] Document config/env examples, controlled-mail validation, shared SMTP budget, limiter topology, migration/backup and feature-disable rollback. No normal database or live-mail change without its own authorized execution scope.
   - [ ] Delegate final documentation reconciliation to spec-updater with sole ownership of affected specs/operational docs after code/tests settle. Review its diff and unresolved gaps; synchronize frontend-source shared docs to backend. Update TECH_STACK only if actual tool adoption changes.
   - [ ] Check acceptance against evidence, get final scoped review, and mark P3-01 verified only if every complete acceptance criterion passes. Record missing release/production evidence separately; no deployment implied. Review and commit independently in both repositories.

---

## ✅ Acceptance Criteria

**Functional**

- [ ] Verified client email/password signup, login/logout and password recovery work with isolated staff/client sessions.
- [ ] Saved properties persist safely across sessions with limit, lifecycle and pagination behavior.
- [ ] Authorized staff send/revoke invitations; only the verified invited account accepts; Manager/Admin unlink immediately removes appointment access.
- [ ] Clients see only linked-lead appointments and their property, Dubai date/time and status; CRM appointment management remains staff-only.
- [ ] No automatic lead creation/linking from registration/save/inquiry and no contact-match claims.

**Non-functional** (performance, security, accessibility, reliability)

- [ ] Backend response redaction, cache isolation, rate bounds, concurrent-save/link invariants and token lifecycle pass integration checks.
- [ ] Responsive/keyboard/native-zoom checks and existing affected behavior pass; reuse primitives and native auth protocol.
- [ ] Additive migrations, both repository quality gates, cross-repository browser checks and final documentation review pass with explicit evidence.

---

## 🧪 Validation Plan

**Manual tests**

- Use two clients plus Agent/Manager/Admin; review captured verification/reset/invite emails and complete registration, saves, invite acceptance and appointment refresh/unlink. Verify empty/error/expired/wrong-account paths and no edit controls.
- Inspect layouts, long content, keyboard focus/announcements, native zoom and authenticated runtime diagnostics. Live SMTP/production release checks remain a later operational gate.

**Automated tests**

- Run task-specific auth/save/invite/viewing/migration tests, contract validation, frontend unit/browser flows and existing affected regressions; then both `bun run check` gates and disposable backend `bun run db:check`.
- Use controlled clocks, separate cookie jars and captured SMTP; include concurrency, response loss, stale invitations, same-email identity isolation and exact DTO redaction.

**Rollback / mitigation**

- Default portal off. Disable it to stop client auth/data/invitation actions, retain records and use a schema-compatible build. Preserve existing staff/public routes and backups; do not reverse migrations by dropping client data.

---

## ⚠️ Risks & Open Questions

**Risks**

- **Risk:** Client signup accidentally gains staff access — _Mitigation:_ distinct models/secret/cookies, native route allowlist and direct cross-realm tests.
- **Risk:** A stale/misaddressed invitation exposes appointments — _Mitigation:_ explicit verified-email acceptance, current-context recheck, unique link constraint and Manager/Admin unlink.
- **Risk:** SMTP delay/outage or shared quota makes account flows unreliable — _Mitigation:_ bounded sends, resend states, no automatic uncertain retries and verified shared mail budget before activation.
- **Risk:** Proposed native auth behavior differs in installed 1.7.12 — _Mitigation:_ inspect installed source/types and prove model/token isolation before downstream tasks.

**Open questions**

- None for the implemented local slice. Production activation needs the documented SMTP, shared-limit, provider-budget, migration/backup and controlled-recipient checks.
