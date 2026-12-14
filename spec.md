# Backend project specification

Status: Project overview. Foundation, staff authentication/roles, property management, public discovery APIs and demo data are verified.

## Enabled locally; production activation pending P3-02 — private document uploads

The [feature specification](specs/private-document-uploads/spec.md), [backend-owned contract](specs/private-document-uploads/contract.md) and [implementation plan](docs/superpowers/plans/2026-12-14-private-document-uploads.md) record private storage, client/agent document workflows, auditable grants and transactional-email intents. Full Vitest passed 464 tests in 107 files; final focused reassignment/document regressions, lint, build and type checking passed. The normal development database migration and `scripts/check-database.ts` passed after backup. Real ClamAV desktop and mobile flows passed two-sided uploads, staff sharing, rejection and replacement, reuse across two enquiries, independent withdrawal and cancellation, English/Arabic views and desktop 200% zoom. P3-02 stays unchecked pending controlled-recipient email validation, production storage/backup approval and rollout.

## Implemented locally; final browser acceptance pending P3-05 — Arabic and English support

The [feature specification](specs/arabic-english-support/spec.md), [backend-owned contract](specs/arabic-english-support/contract.md) and [implementation plan](docs/superpowers/plans/2026-12-08-arabic-english-support.md) cover both languages across public pages, client portal and staff CRM, with `next-intl`/RTL UI work and manually maintained Arabic property content. The backend implementation and its API reconciliation are locally verified: `titleAr`, `descriptionAr` and derived Arabic title search are additive; authorized property/read projections preserve existing privacy boundaries; and public editorial reads negotiate bounded English/Arabic preferences with explicit resolved-language metadata. Backend `bun run check` passed 438 tests in 102 files, the preview-copy migration rehearsal and `db:check` passed, and frontend API snapshots/types, `api:check`, lint, formatting, type checking, production build and 555 unit tests passed. A final active Arabic Contact runtime inspection was clean. The normal development database was not activated, and the broad browser run was aborted rather than claimed as clean. P3-05 remains unchecked only for human review of required Arabic copy and complete keyboard/dialog/calendar interaction coverage across every surface; the broad run is not an additional gate.

## Verified locally P3-03 — deal commissions

[Feature specification](specs/deal-commissions/spec.md), [backend-owned contract](specs/deal-commissions/contract.md) and [delivery plan](docs/superpowers/plans/2026-12-07-deal-commissions.md) verify explicit Won-lead deals, receipt collection, full-collection-gated agent payments, corrections and role-redacted records. Backend `bun run check` passed 430 tests in 100 files; frontend `bun run check` passed 502 tests in 70 files and build. The earlier commission Playwright suite passed 10/10 after the tablet layout repair; a later 12-case review matrix had two ambiguous-selector failures, followed by a passing focused desktop/mobile replay. A consistent backup preceded applying all five pending additive migrations to the original local database; existing-row fingerprints/counts, `foreign_key_check` and `db:check` passed, and normal servers were restarted and health-checked. Deployment and production activation are not claimed.

## Verified locally P3-01 — client portal

[Feature specification](specs/client-portal/spec.md), [backend-owned contract](specs/client-portal/contract.md) and [delivery plan](docs/superpowers/plans/2026-11-27-client-portal.md) verify isolated client email/password accounts, saved properties and staff-invited read-only viewing access. Backend checks (417 tests), fresh/populated disposable migrations and `db:check`; frontend API parity, quality gate (487 tests) and production build; focused browser coverage (15 passed, three intentional duplicate skips) and native 200% review passed. A prior broader 102-case browser attempt was not clean: each of its six failures has a passing focused replay. Its additive migration is applied to the original local database; production activation, live SMTP/inbox verification and deployment remain separate.

## Verified locally P3-04 — record activity log

[Feature specification](specs/record-audit-log/spec.md), [backend-owned contract](specs/record-audit-log/contract.md) and [implementation plan](docs/superpowers/plans/2026-11-26-record-audit-log.md) verify atomic business-change events and full agency reads for Admin/Manager, including Admin actions. Backend `bun run check` passed lint, format, typecheck, build and 390 tests in 89 files; fresh/populated disposable migrations and `db:check` passed. Its additive migration is applied to the original local database; deployment, production retention/backup decisions and earlier roadmap release gates remain separate.

## Verified P2-07

The [agent performance reporting specification](specs/agent-performance-reporting/spec.md), [backend-owned contract](specs/agent-performance-reporting/contract.md) and [implementation plan](docs/superpowers/plans/2026-11-18-agent-performance-reporting.md) verify the read-only `GET /api/v1/staff/reports/agent-performance` report. It uses Dubai date windows, role-scoped historical aggregates, provable assignment attribution, first-ever Won credit, recorded follow-up cohorts and explicit coverage limits. Backend quality gates passed with 310 tests in 65 files; frontend quality gates passed API parity, lint, format, typecheck, 440 tests in 62 files and build. Separate clean serial desktop/mobile projects accounted for all 508 discovered browser cases with zero failures; a separate dashboard fixture passed 16/16. No deployment, normal-database migration or native Safari verification is claimed.

## Verified P2-05

The [lead duplicate detection specification](specs/lead-duplicate-detection/spec.md), [backend-owned contract](specs/lead-duplicate-detection/contract.md) and [implementation plan](docs/superpowers/plans/2026-11-16-lead-duplicate-detection.md) verify permission-scoped phone matching, explicit acknowledgement, historical backfill and CSV v2 compatibility. Patched frontend/backend checks, disposable migration verification, runtime inspection, responsive/native-zoom review and the final clean serial browser run passed. No deployment or normal-database migration is claimed.

## Verified P2-06

The [lead temperature tags specification](specs/lead-temperature-tags/spec.md), [backend-owned contract](specs/lead-temperature-tags/contract.md) and [implementation plan](docs/superpowers/plans/2026-11-17-lead-temperature-tags.md) verify manual staff temperature, default `unassessed`, scoped list/pipeline/export filtering and activity history. Backend final `bun run check` passed lint, formatting, typecheck, 285 tests in 61 files and production build; the resumed disposable `bun run db:check` passed. Frontend final checks/build passed. The browser matrix covers all 486 current tests exactly once: 419 passed and 67 expected skips, with no failures/missing/unexpected/duplicates. It combines a November 17 interrupted run and the November 18 resumed fresh-fixture run, and is not represented as one uninterrupted clean run. Responsive/native-zoom/keyboard review and the November 18 runtime inspection passed. No deployment or normal-database migration is claimed.

## Purpose and scope

Provide the agency's independently versioned Express API, owning business rules, authorization, persistence and file storage for the public website and internal CRM. Deliver one verified feature slice at a time. The client portal and private documents are optional capabilities with separate activation requirements.

This file defines project-wide scope and boundaries and indexes existing specifications. Detailed behavior, contracts and acceptance criteria belong in feature specs; this overview does not replace them or mark planned features delivered.

## Verified baseline

- P2-04 is verified through authenticated lead/property CSV export and Admin/Manager all-or-nothing imports. Each export service validates current staff inside its bounded selection transaction; explicit role-specific projections protect Agent owner details. The [CSV import/export specification](specs/csv-import-export/spec.md) and [backend-owned contract](specs/csv-import-export/contract.md) define the historical export slice. The verified [property import specification](specs/property-import/spec.md) and [lead import specification](specs/lead-import/spec.md) define property-draft and New/unassigned/unlinked lead imports with durable aggregate receipts. Duplicate detection remains separate P2-05.

- The [CRM notifications](specs/crm-notifications/spec.md) feature verifies P2-02 with recipient-scoped persistent inbox rows, idempotent reads and payload-free SSE invalidation for lead assignment/reassignment. Viewing changes, due-task reminders and staff website-inquiry alerts are verified supplemental producers. It uses an additive SQLite migration, an earliest-due-first 100-candidate reminder scan, and a startup-selected signal adapter: memory by default or locally verified opt-in Redis Pub/Sub with dedicated publisher/subscriber clients. Redis activation, deployed ingress and broader multi-host readiness remain separate operations work. Email delivery is verified separately below.
- The [website enquiry acknowledgement specification](specs/lead-auto-reply/spec.md) verifies local P2-01 delivery for new website enquiries with optional email only: an encrypted SQLite ledger, Redis/BullMQ dispatcher and separate SMTP worker. It does not add public delivery status, manual/import triggers, WhatsApp, viewing/auth emails or live-mail authorization. Sender/reply-to approval, provider quota, production Redis/worker hosting, normal-database migration and deployment remain operational gates.

- The [shared transactional email specification](specs/transactional-emails/spec.md) extends that delivery to ten kinds with one `transactional-emails` queue: staff assignment, viewing changes, due tasks and enquiries; customer acknowledgement and viewing confirmation/reminder/reschedule/cancellation. Producers capture intent transactionally; live eligibility checks and permanent suppression fence obsolete work. Worker publication failures keep readiness unavailable until publication succeeds, while lost enqueue acknowledgements recover through a later healthy pass, and shutdown drains the active maintenance pass before dependencies close. The 2026-11-23 post-fix backend gate passed with 350 tests in 76 files and a disposable migration/rerun/database check; the frontend gate and one clean 18-case captured-SMTP browser run also passed. No HTTP contract or dependency changes were required. New groups default off; production activation and deployment remain separate.

- The [CRM property matching](specs/property-matching/spec.md) feature verifies P2-03 locally: `listLeadPropertyMatches` authorizes live staff and current lead access in the same SQLite transaction as an available, published public-listing search. Its additive read-only contract is in the leads OpenAPI document and the matching frontend snapshot. No migration, provider or extraction path is included; backend checks, integration coverage and OpenAPI parity passed. Deployment remains pending.

- The [shared CRM workspace presentation compatibility record](specs/crm-workspace-presentation/spec.md) confirms the delivered frontend-only collection/calendar styling uses existing staff contracts. No Express route, schema, migration, configuration, dependency or authorization change was made; native 200% browser zoom remains frontend-owned and unresolved.

- The [public agency directory-languages projection](specs/public-agency-pages-redesign/spec.md) is delivered as a backward-compatible summary field for the public agency-page redesign. It changes no persistence, authentication, inquiry or assignment behavior; native 200% browser-zoom verification remains frontend-owned and unresolved.

- The [pull request branch naming workflow](specs/branch-naming/spec.md) is locally verified for PRs into main. GitHub-hosted execution and required-check activation remain pending.

- Dedicated disposable desktop/mobile pipeline Manager and Agent identities isolate browser sign-in budgets. The frontend Kanban reuses existing lead APIs and permissions; this delivery adds no production API or schema change. See the verified [sales-pipeline integration fixture](specs/sales-pipeline/spec.md).

- Express application factory, health endpoint, structured errors, request IDs, validated configuration and logging.
- Prisma/SQLite connection verification and Better Auth User, Session, Account and Verification schema migrations.
- Local storage adapter, public image delivery and validated public-property uploads; default-off private-document storage is separately authorized and never publicly served.
- Independent tooling, CI and validation commands. See the [foundation specification](specs/project-foundation/spec.md) for recorded evidence.
- Repository-contained shared documents and mockup. See [documentation organization](specs/documentation-organization/spec.md).
- Better Auth 1.7.12 staff authentication, trusted operator lifecycle commands, and Admin/Manager/Agent session identities. See the [staff authentication and roles specification](specs/staff-authentication-and-roles/spec.md).
- Property and PropertyPhoto persistence, role-enforced lifecycle/photo APIs, public listing/detail APIs and public WebP image delivery. See the [property-management specification](specs/property-management/spec.md).
- Property routes use named transport/authentication middleware, and property persistence input is explicitly selected before database writes. See the [property route and write-boundary readability specification](specs/property-route-readability/spec.md).
- An explicit local/demo seed command for 15 fictional, labelled listings and generated illustrative images. See the [demo-property-data specification](specs/demo-property-data/spec.md).
- Disposable Manager identities support the frontend desktop/mobile navigation browser suite without changing production authentication or authorization behavior. See the [navigation test-fixture specification](specs/navigation-test-fixture/spec.md).

Public inquiries and staff lead management are implemented with role-enforced ownership, optimistic versioning, receipts and append-only activity. See the [lead-management specification](specs/lead-management/spec.md) and [backend-owned API contract](docs/api/leads.openapi.yaml).

The [project review remediation](specs/project-review-remediation/spec.md) verifies SQLite-side literal Unicode search/count/pagination with bounded application reads, normalized search-field migration/backfill, and default fictional media in disposable browser fixtures. API contracts, roles and roadmap scope are preserved.

The [November 5 Phase 1 review remediation](specs/phase-one-review-remediation/spec.md) verifies signed-only production inquiry ingress and transaction-scoped current-staff validation. Backend full checks, clean cross-repository browser/dashboard/runtime acceptance pass; Git-delivery acceptance remains open, and P1-14/P1-18 remain unchecked.

## Planned product scope

The [Redis notification Pub/Sub specification](specs/notification-redis-pubsub/spec.md) and [implementation plan](docs/superpowers/plans/2026-11-23-notification-redis-pubsub.md) record locally verified opt-in cross-process inbox refresh hints. API startup remains memory by default; Redis mode requires a private Redis URL and environment-specific channel, uses no separate worker, and leaves database inboxes and HTTP/SSE contracts unchanged. This is not production activation, deployed-ingress verification or full multi-host readiness.

Viewing and task workflows are verified. Agent performance reporting is verified; broader reporting remains future work. The frontend pipeline is verified against the existing lead API. Remaining Phase 3 enhancements remain subject to the roadmap.

The verified [public contact and agent pages specification](specs/public-contact-and-agents/spec.md) additionally records the public editorial content boundary and property-independent enquiries into existing lead persistence. Its [contract](specs/public-contact-and-agents/contract.md) is implemented. The fictional demo delivery is complete; real-business publication remains an operational content/approval gate.

The 2026-10-27 review remediation retains the existing API, permissions, schema and delivery scope while canonicalizing phone whitespace before validation/search/receipt hashing and preserving separate property/context and submission locks around shared public-inquiry persistence. The affected feature specs record completed focused evidence. The full browser run reported 163 passed, 8 intentional skips and one pointer-cancel test synchronization failure. After correcting the test to wait for settled drop-animation geometry and verify an active drag before Escape, that case passed three consecutive isolated reruns. All 164 applicable browser cases are covered across these runs; a single clean full-suite rerun is not claimed.

Staff authentication and Admin/Manager/Agent identities, property management, public discovery APIs and lead ownership are delivered within the verified baseline above.

The [roadmap](ROADMAP.md) owns checklist IDs and progress. The [authentication feature spec](specs/staff-authentication-and-roles/spec.md) is verified for P1-01 and the identity portion of P1-02. The [lead-management specification](specs/lead-management/spec.md) verifies ownership and delivery of P1-03–P1-09, P1-20–P1-22 and P1-16.

The auth implementation uses Better Auth 1.7.12's native server handler in Express with a Better Auth React client in Next.js. SQLite is the only database for this delivery. No PostgreSQL provider/driver, migrations or compatibility tests are included; any future database migration is separate work.

## Architecture, contracts and access

- Business features follow feature-local routes -> controller -> service -> repository -> Prisma, with service-owned workflows/permissions and transaction coordination. The properties module implements this [adopted convention](specs/business-module-layering/spec.md). Better Auth remains native and is exempt from these business layers.
- Express owns persistence, validation, business rules, permissions and storage. The frontend consumes the API and never imports backend source.
- The [OpenAPI contract](docs/api/openapi.yaml) owns implemented HTTP contracts. Define schemas, validation, errors and permissions alongside each new endpoint.
- Health is liveness, not database readiness or proof of staff authorization.
- Public inquiry responses exclude lead data; staff lead data remains role-scoped and excludes property-owner details, staff email and receipt material.
- SQLite and local public-image storage are current choices. PostgreSQL and S3 are deferred migrations; private documents use separately authorized storage and delivery while their capability is enabled.
- Define session lifecycle, browser/proxy behavior and authenticated server requests in the authentication specs before implementation.
- Viewing management is verified. It adds the backend-owned `/api/v1/staff/viewings` contract, additive SQLite persistence and current-lead-assignment authorization; see [the feature specification](specs/viewing-management/spec.md) and [OpenAPI contract](docs/api/viewings.openapi.yaml). Booking never changes lead stage or inquiry property.
- Follow-up tasks are verified at `/api/v1/staff/tasks` with additive SQLite persistence, current-lead-assignment authorization, versioned writes, durable creation receipts and server-derived overdue state; see [the feature specification](specs/follow-up-tasks/spec.md) and [OpenAPI contract](docs/api/tasks.openapi.yaml). Backend checks, task-focused browser evidence and the final unchanged serial legacy browser regression passed; P1-26/P1-27 are checked off. Broader reporting remains future work.
- The verified [agency dashboard](specs/agency-dashboard/spec.md) completes P1-28–P1-30 with a read-only `/api/v1/staff/dashboard` aggregate, one authorized SQLite snapshot, no-store responses and no lead records. Its [contract](specs/agency-dashboard/contract.md) and [OpenAPI definition](docs/api/dashboard.openapi.yaml) are implemented. Backend/frontend full checks, final 16/16 dashboard browser coverage and visual QA passed; the feature specification records the separate non-clean legacy-run limitation.

## Specification and documentation ownership

- This `spec.md`: project purpose, boundaries and verified-baseline summary.
- [Feature specs](specs/README.md): detailed requirements, contracts, acceptance and evidence; use the existing template.
- [ROADMAP.md](ROADMAP.md): feature progress; [TECH_STACK.md](TECH_STACK.md): installed and deferred tools.
- [README.md](README.md) and [development guide](docs/development.md): setup and operational commands.
- [AGENTS.md](AGENTS.md): contribution instructions; [architecture](docs/architecture.md): implemented technical boundaries.

Keep this overview current as features are verified. Do not duplicate full feature requirements here. If documents disagree, reconcile them before implementation; do not silently override a feature contract. Shared documents use the frontend-first synchronization policy; this project-specific spec is maintained independently of the frontend root spec. The [homepage mockup](docs/design/homepage-maroon-ivory-charcoal.png) records frontend design direction, not backend functionality.

The verified [shared-code naming maintenance](specs/shared-code-naming/spec.md) aligns reusable infrastructure and UI names with their actual ownership. All callers use the new module paths directly; business behavior, API contracts, permissions and roadmap completion states are unchanged.

## Validation

Use feature-specific acceptance checks and the repository quality commands documented in [AGENTS.md](AGENTS.md). The auth slice passed backend quality checks, real SQLite migrations and cross-repository browser/lifecycle validation recorded in its feature specification.
