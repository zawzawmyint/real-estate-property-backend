# 🧭 Real Estate Agency Master Roadmap

> **Goal:** Deliver the public property website and internal CRM feature by feature, then add selected enhancements and the optional client portal.

---

## 🎯 Objective

Track every Phase 1, 2 and 3 feature from the original **Real Estate CRM Checklist**, without treating project setup as completed business functionality.

**Current baseline:** Foundation is complete; 28 Phase 1, eight Phase 2 and three Phase 3 checklist items are locally verified; 4 Phase 1–3 checklist items remain pending. The original five portfolio delivery items are retained separately. This roadmap is the workspace-wide source of truth for feature progress; repository-local specifications define implementation and acceptance.

**November 5 Git delivery:** Frontend implementation commit `655587e6dc10ea467223c1b1c06c4984f86bba1b` and backend implementation commit `5086b6507f0c12e99a5e309ef6313429a7509c9f` were pushed to their existing working branches after user authorization. The [review remediation](specs/phase-one-review-remediation/spec.md) Git-evidence item F08 is complete. P1-14/P1-18 remain open at 28/30; the later property-form pre-hydration defect was resolved on November 6 in the [property-management specification](specs/property-management/spec.md). No deployment occurred.

---

## 📦 Scope

**In scope**

- **Phase 1:** All core public website and staff CRM features: 30 checklist items.
- **Phase 2:** All eight enhancement items are locally verified; production activation and deployment remain release work.
- **Phase 3:** Five optional stretch items, including the client portal, after earlier releases are live.
- **Delivery:** Five original portfolio/demo items, tracked separately from product features.

**Out of scope**

- Implementing features simply by recording them here.
- Treating earlier discussion suggestions as approved changes to the original checklist.
- A committed timeline, estimates, hosting selection or unverified completion claims.

---

## ⚙️ Assumptions & Constraints

**Technical**

- Installed tools, planned tools and adoption rules are recorded in the [tech stack document](TECH_STACK.md). Deferred packages remain uninstalled until their features need them.
- Separate `frontend/` and `backend/` Git repositories inside this workspace. Express owns business rules, permissions, persistence and file storage; Next.js consumes its API.
- SQLite and backend local-disk image storage initially. PostgreSQL and S3 remain future migration options requiring explicit data transfer.
- Public discovery, CRM property inventory/lifecycle and listing-photo workflows are implemented with backend-enforced resource authorization. CRM authentication and Admin/Manager/Agent roles, public inquiries, lead ownership, lead follow-up, viewing management, verified follow-up tasks, the P1-10 pipeline and the agency dashboard are implemented; broader reporting remains future work.
- Demo property images are generated illustrative fixtures. The source checklist's free-photo wording is preserved below; this records the agreed change in image sourcing.

**Product / Business**

- Deliver the public website and internal CRM first; add the client portal later.
- Complete and verify one useful slice before moving to the next. Full Phase 1 remains the release target; smaller slices are milestones within it.
- **Design direction:** Maroon (`#701F35`), warm ivory (`#FAF8F5`) and charcoal (`#252329`) are implemented in the public property screens. Property Finder informs clear search, photography and property information while Avenor remains distinct. The selected [homepage mockup](docs/design/homepage-maroon-ivory-charcoal.png) is a visual reference; its branding, imagery and listings are illustrative.
- Preserve Phase 2 and Phase 3 assignments. Suggestions such as moving assignment notifications earlier require a recorded scope decision before changing phase membership.
- The original delivery checklist assumes a portfolio/demo. Its demo accounts, sample-data labeling and case study apply to demo delivery, not automatically to a real client's production system.

**Dependencies**

- Staff authorization must precede access to real private CRM data.
- Property publishing enables public discovery; inquiry capture enables lead follow-up; leads and properties enable viewings.
- Pipeline, source and outcome data are required before trustworthy dashboard and performance reporting.
- Portal access, document permissions, commissions and localization need their own specifications before implementation.

---

## 🧩 Proposed Approach

Shared-document policy: edit shared content in the frontend repository first and synchronize the backend copy in the same delivery. Links in each copy resolve within that repository. Companion-repository source paths are shown as text because GitHub remotes are not configured. Repository-local feature specs and API contracts remain authoritative for their respective projects.

**Completed foundation**

- [x] Independent frontend/backend repositories, tooling, CI and setup documentation.
- [x] Public/CRM shells, shared UI foundations and verified API connectivity.
- [x] Prisma/SQLite connection, local storage adapter and technical boundary tests.
- [x] Repository-local SDD templates and specification conventions.

Foundation evidence: [workspace specification](docs/shared/foundation-spec.md), [frontend specification](specs/project-foundation/spec.md), backend specification (companion repository: `backend/specs/project-foundation/spec.md`).

**Feature specifications**

- Before implementation, create `specs/<feature-name>/spec.md` in each affected repository, using the [frontend template](specs/_template/spec.md) or backend template (companion repository: `backend/specs/_template/spec.md`).
- The spec slugs below are proposed names, not existing specs or a requirement to implement an entire group at once. A group may be split into smaller named slices while preserving its checklist IDs.
- Define permissions, fields, API requests/responses, UI states and observable acceptance criteria. Update the backend-owned API contract (companion repository: `backend/docs/api/openapi.yaml`) when introducing endpoints.
- Public responses must exclude private owner details and staff-only lead data. Keep that requirement explicit in the relevant feature specs.

**Tracking rules**

- Stable IDs identify original checklist items. Every unchecked item starts **Not started**.
- Use **Specifying**, **In progress**, **Blocked** or **Verified** when recording an active item's status below; include the ID and relevant spec links.
- Check an item only after its frontend/backend behavior, permissions and acceptance checks are verified. A partly completed multi-part item stays unchecked.
- When an item is verified, add dated evidence and spec links to the delivery record. Keep this roadmap and the affected specs synchronized in the same delivery.
- Keep the frontend roadmap as the editing source and synchronize the backend copy in the same delivery. Preserve matching checklist IDs and status in both repositories. Each repository's specs remain independently usable if it moves elsewhere.

**Delivered slices:** [staff authentication and roles](specs/staff-authentication-and-roles/spec.md) verifies P1-01 and staff identities for P1-02. [Inquiry capture and lead management](specs/lead-management/spec.md) verifies P1-03–P1-09, P1-16 and P1-20–P1-22.

**Verified maintenance (2026-10-23):** [header/sidebar polish](specs/header-sidebar-polish/spec.md) and [typography](specs/typography/spec.md) improve the delivered public/CRM experience without completing an additional roadmap item. P1-18 remains unchecked because its wider public mobile-layout scope is still incomplete.

**Verified (2026-10-26):** [inquiry capture and lead management](specs/lead-management/spec.md) delivers P1-03–P1-09, P1-16 and P1-20–P1-22: manager-distributed inbox, manual and website leads, ownership, stage changes, notes/calls and timeline. P1-10 Kanban was subsequently verified on 2026-10-27; viewings/tasks, notifications and wider P1-18 mobile acceptance remain separate.

---

## 🚀 Execution Plan

**Suggested delivery sequence** — proposed milestones, not additional requirements:

1. **Staff access** — _(role: fullstack)_ — login, logout and server-enforced staff permissions.
2. **Publish a property** — _(role: fullstack)_ — property management, image handling and public listing/detail display; decide draft/publish behavior in its spec.
3. **Capture and follow up on interest** — _(role: fullstack)_ — inquiry creates a CRM lead, staff assign it, agent records notes and changes its stage. This completes the first business flow.
4. **Arrange viewings and follow-ups** — _(role: fullstack)_ — scheduling, calendar, feedback and dated tasks.
5. **Complete Phase 1** — _(role: fullstack)_ — remaining public pages/search/demo data, activity, drag-and-drop and validated dashboard metrics; deploy the complete core release.
6. **Select Phase 2 activation slices** — _(role: fullstack)_ — complete production migration, activation and deployment gates for the chosen locally verified enhancements, then stage the remainder.
7. **Evaluate Phase 3** — _(role: fullstack)_ — specify optional features only after earlier releases are live; client portal remains later work.

### Phase 1 — Core features (MVP)

**Release rule:** Finish and deploy all of Phase 1 first. The following 30 items preserve the source checklist's scope.

#### Authentication and roles

**Verified specification:** [staff authentication and roles](specs/staff-authentication-and-roles/spec.md). Better Auth 1.7.12 React client in Next.js, native Better Auth server in Express, SQLite only. It does not grant any business-resource permissions.

- [x] **P1-01** Staff login and logout
- [x] **P1-02** Three roles: Admin, Manager, Agent
- [x] **P1-03** Agents only see their own leads

#### Lead management

**Verified specification:** [lead management](specs/lead-management/spec.md).

- [x] **P1-04** Create leads manually (call, walk-in)
- [x] **P1-05** Create leads automatically from the website inquiry form
- [x] **P1-06** Fields: name, phone, email, budget, buy or rent, property, source, status, agent
- [x] **P1-07** List with search, filters (status, source, agent) and sorting
- [x] **P1-08** Assign and reassign leads to agents

#### Sales pipeline

**Verified (2026-10-27):** [sales pipeline Kanban](specs/sales-pipeline/spec.md) completes P1-10 using existing lead reads, versioned stage changes and permissions. The responsive board includes accessible pointer/keyboard movement, confirmation, pagination and recovery.

- [x] **P1-09** Stages: New, Contacted, Viewing Scheduled, Offer, Won, Lost
- [x] **P1-10** Kanban board with drag-and-drop between stages

#### Property management

**Status: Verified** — [property management and public discovery](specs/property-management/spec.md) and [demo property presentation](specs/demo-property-data/spec.md). Backend checks passed with 56 tests in 13 files, frontend checks passed with 51 unit tests plus production build/API drift validation, and 40 desktop/mobile browser checks passed.

- [x] **P1-11** Add, edit, delete and archive properties
- [x] **P1-12** Fields: title, type, price, location, beds, baths, area, photos, status, owner name and phone
- [x] **P1-13** Properties show on the public site automatically

#### Public website

**Historical delivery record (2026-11-02): public agency pages redesign** — selected mockups 1/5/9 define the delivered directory, editorial profile and split Contact presentation, including an independent directory enquiry form and the additive public directory-languages projection. See the [repository-local specification](specs/public-agency-pages-redesign/spec.md), [design QA](specs/public-agency-pages-redesign/design-qa.md) and [implementation plan](docs/superpowers/plans/2026-11-02-public-agency-pages-redesign.md). The native-zoom limitation is historical evidence from that delivery; later November 4 Chrome zoom evidence is recorded in the public-completion specification. The November 5 remediation record below verifies the clean serial browser run, separate dashboard acceptance and guarded runtime checks. Git delivery remains pending. P1-14/P1-18 remain unchecked; Phase 1 stays 28/30 verified.

**Delivered with a verification limitation (2026-11-02): public property pages redesign** — frontend presentation for `/properties` and `/properties/[id]` now has horizontal listing cards with outlined actions, compact architectural linework and the selected photo-first detail/inquiry layout. Authoritative frontend specification: `frontend/specs/public-property-pages-redesign/spec.md`; plan: `frontend/docs/superpowers/plans/2026-11-02-public-property-pages-redesign.md` (workspace paths; frontend-owned documents are not duplicated in backend). API drift, lint, formatting, TypeScript, 271 unit tests, isolated production build, focused integration, normal runtime inspection and scoped visual QA passed. The serial public regression's only failure was native-browser zoom setup; neither bundled browser spawn nor Edge automation could set/prove canonical 200% zoom, so that acceptance remains blocked. No backend API/schema change was delivered; listing-description previews remain excluded. P1-14/P1-18 remain unchecked; Phase 1 stays 28/30 verified.

**Verified presentation delivery (2026-10-30):** [Cinematic maroon homepage redesign](specs/public-homepage-redesign/spec.md) and its [implementation plan](docs/superpowers/plans/2026-10-30-public-homepage-redesign.md) deliver the selected latest refinement option 3 as frontend presentation only, with no backend contract change. Constituent frontend API drift, lint, formatting and type checks, 271 unit tests and an isolated production build passed; runtime inspection on the normal preview was clean and [visual QA](specs/public-homepage-redesign/design-qa.md) passed. The final selected browser suite passed 102 cases with 20 intentional skips and no failures. It used scratch-preview origin adaptation, so it is not a normal-port-3100 integration claim. This supersedes the earlier homepage composition while preserving pending public-completion acceptance. P1-14/P1-18 remain unchecked and Phase 1 stays 28/30 verified.

**Current specs:** [property management and public discovery](specs/property-management/spec.md), [demo property presentation](specs/demo-property-data/spec.md), and [public contact and agent pages](specs/public-contact-and-agents/spec.md).

**Historical verification record (2026-10-30): P1-14 and P1-18** — this records the initial homepage completion candidate, whose focused public coverage passed 11 cases with 9 intentional skips. Its interrupted serial run and missing dashboard fixture are historical limitations, superseded by the later November 4 evidence recorded in the [frontend specification](specs/phase-one-public-completion/spec.md). The November 5 remediation record below verifies the clean serial browser run, separate dashboard acceptance and guarded runtime checks. Git delivery remains pending. Both checklist items remain unchecked and Phase 1 remains 28/30 verified; deployment is separate.

**Verified demo delivery (2026-10-27):** P1-17 provides Contact, Our agents and individual profiles, plus a property-independent enquiry form that creates an unassigned Website/New CRM lead. The public content catalog and APIs use fictional demo content with no published direct contact details. P1-18 remains unchecked; real-business publication still requires approved contact/profile/portrait content and inquiry usage wording.

The verified property and lead deliveries cover filtered listings P1-15, search/featured portions of P1-14, the complete P1-16 detail/gallery/inquiry flow, and responsive property screens within P1-18. P1-14 and P1-18 remain unchecked because their wider scope is incomplete. P1-19 is complete with generated illustrative fixture images, not the source checklist's free photos.

- [ ] **P1-14** Home page with search bar and featured listings
- [x] **P1-15** Listings page with filters
- [x] **P1-16** Property detail page with gallery and inquiry form
- [x] **P1-17** Contact and agent pages
- [ ] **P1-18** Mobile-friendly layout
- [x] **P1-19** Sample data: 15 to 30 demo properties with free photos

P1-18 covers the delivered public feature screens, not just the responsive foundation shell. For P1-19, use generated dummy images as agreed, and label sample records appropriately.

#### Client profile and activity

**Verified specification:** [lead management](specs/lead-management/spec.md).

- [x] **P1-20** One page per lead with all details
- [x] **P1-21** Notes and call logs
- [x] **P1-22** Activity timeline

This is an internal staff view of a lead, not the Phase 3 client portal. Its activity timeline is also distinct from the Phase 3 audit log of who changed records.

#### Viewings

**Verified (2026-10-29):** [viewing management](specs/viewing-management/spec.md) completes P1-23–P1-25 with the [delivery plan](docs/superpowers/plans/2026-10-28-viewing-management.md). Two final-source browser runs passed with no failures: 34/34 viewing cases and 165 existing cases with 9 conditional project/viewport skips.

- [x] **P1-23** Schedule a viewing for a lead and a property
- [x] **P1-24** Calendar view
- [x] **P1-25** Feedback notes after the viewing

#### Tasks and reminders

**Verified (2026-10-29):** The [follow-up tasks specification](specs/follow-up-tasks/spec.md) and [implementation plan](docs/superpowers/plans/2026-10-29-follow-up-tasks.md) record lead-linked dated tasks, assignment-derived responsibility and overdue highlighting. Backend/frontend quality gates passed; every task case has passing evidence across the documented worker/serial reruns, and the unchanged serial legacy regression passed 199 cases with 9 conditional viewport/project skips and no failures.

- [x] **P1-26** Create follow-up tasks with date and time
- [x] **P1-27** Highlight overdue tasks

The source requires dated tasks and overdue highlighting here; scheduled email or WhatsApp reminders are not silently added.

#### Dashboard

**Verified (2026-10-29)** — [agency dashboard](specs/agency-dashboard/spec.md) and its backend-owned contract complete P1-28–P1-30. Backend/frontend full checks passed; the final dedicated dashboard suite passed 16/16 with refreshed desktop/mobile captures and visual QA. The revised pipeline session test passed six focused repeats. Legacy evidence is the union of two non-clean parallel runs but includes a pass for every active case; the feature spec records that limitation. Phase 1 is now 28/30 complete; P1-14 and P1-18 remain unchecked.

- [x] **P1-28** New leads this week, deals won, conversion rate
- [x] **P1-29** Chart: leads by source
- [x] **P1-30** Chart: pipeline by stage

### Phase 2 — Features that make it stand out

**Selection history:** The initial opt-in selections were the public property chatbot, CRM property matching and CRM assignment notifications. All eight original Phase 2 checklist items are now locally verified; this does not claim that a Phase 2 production release is live.

#### Automation and matching

**Locally verified — 2026-11-23, P2-02 follow-up:** [Redis notification transport compatibility](specs/notification-redis-pubsub/spec.md) records backend opt-in cross-process refresh hints with unchanged browser inbox/SSE behavior. The backend owns the feature specification and implementation plan in its independent repository. Memory remains the default; Redis mode uses dedicated API publisher/subscriber clients, no worker, private configuration and an environment-specific channel. Backend checks (365 tests in 79 files) and frontend checks (440 tests in 62 files), disposable migration/database checks, one four-case Redis-enabled desktop/mobile browser run and active runtime diagnostics passed. This does not claim activation, deployment, normal-database migration, live SMTP, compose/CI Redis 8.2.10 execution, commit or push. P2-02 remains complete; no checklist ID or count changes.

**Specifications:** [website enquiry emails](specs/lead-auto-reply/spec.md), [shared transactional emails](specs/transactional-emails/spec.md), [CRM notifications](specs/crm-notifications/spec.md), and [property matching](specs/property-matching/spec.md).

- [x] **P2-01** [Auto-reply to new leads by email or WhatsApp link](specs/lead-auto-reply/spec.md) — Verified local delivery is automatic email acknowledgement for newly accepted website enquiries only, with optional email, an encrypted database outbox, Redis/BullMQ and an independent SMTP worker. Manual/imported leads and WhatsApp are excluded. Backend 72-file/332-test check, frontend parity/lint/typecheck/440-unit-test checks, fresh migration/database checks, and final Edge browser coverage (23 passed, five expected skips) passed. Live SMTP, sender/reply-to authorization, account-wide quota allocation, production Redis/worker hosting, normal-database migration and deployment remain activation gates.
- [x] **P2-02** [Notify the agent when a lead is assigned](specs/crm-notifications/spec.md) — Verified persistent inbox, read state and SSE assignment/reassignment delivery. The same delivered inbox also supports viewing changes, task reminders and staff inquiry alerts as supplemental slices. Email/WhatsApp auto-reply remains P2-01.
- [x] **P2-03** [Suggest properties that fit a lead's budget and preferences](specs/property-matching/spec.md)

**Shared transactional emails — locally verified (2026-11-20):** [Shared transactional emails](specs/transactional-emails/spec.md) uses one `transactional-emails` queue and worker for staff assignment, viewing, task and website-enquiry messages, plus customer viewing confirmation, reminder, reschedule and cancellation emails. Existing HTTP contracts and P2 checklist statuses are unchanged. Backend 348-test/75-file and frontend 440-test/62-file gates passed; 18 selected desktop/mobile browser cases are covered across an initial run and exact retry. The verified worker lifecycle follow-up passed backend checks with 350 tests in 76 files and a disposable migrated-database check: publication failures keep readiness unavailable until publication succeeds, while lost enqueue acknowledgements recover through a later healthy pass, and shutdown drains the active maintenance pass. No frontend runtime or browser re-run is claimed for that follow-up. Production migration, activation, sender/quota validation, live SMTP/inbox observation and deployment remain separate gates.

**2026-11-23 email closeout:** The final backend gate passed with 350 tests in 76 files after a reviewed suppression-diagnostic correction; the focused regression was observed failing before the correction and passing afterward. The frontend gate passed API parity, lint, formatting, typecheck, 440 tests in 62 files and the production build. Fresh disposable migration, rerun and database checks passed. One clean captured-SMTP Edge run passed all 18 selected desktop/mobile public enquiry, assignment, viewing and task cases. Active frontend runtime inspection on `/properties` reported no configuration, session or browser errors. This does not claim external SMTP, normal-database migration, activation, deployment or inbox observation.

**2026-11-10 notification delivery evidence:** Backend 173/173 tests (43 files), lint, typecheck, production build, disposable migrated database check and fresh/populated migration coverage passed. Frontend 306/306 tests (49 files), contract drift, lint, typecheck, isolated production Webpack build and contract-snapshot parity passed. A targeted Edge suite passed 4/4 desktop/mobile cases against disposable services, and reviewed screenshots plus active-page runtime inspection had no configuration/session errors. This verifies application behavior, not a deployed ingress, Redis fanout, email delivery or the full legacy browser suite.

#### Data tools

**Specifications:** [CSV import/export](specs/csv-import-export/spec.md), [lead duplicate detection](specs/lead-duplicate-detection/spec.md) and [lead temperature tags](specs/lead-temperature-tags/spec.md).

**P2-04 — Verified (2026-11-13):** The historical export slice gives all staff filtered lead/property downloads across pages within existing access, with fixed role-aware columns and bounded CSV responses. The verified [property import specification](specs/property-import/spec.md) and [lead import specification](specs/lead-import/spec.md) add Admin/Manager template, preview, all-or-nothing creation and receipt-backed retry/reload recovery. Import creates property drafts or New/unassigned/unlinked leads respectively; it does not implement duplicate detection.

- [x] **P2-04** CSV import and export for leads and properties

**Lead import — Verified (2026-11-13):** [Lead import specification](specs/lead-import/spec.md) verifies Admin/Manager import of New/unassigned/unlinked leads, whole-batch validation, atomic creation history/receipts and shared CSV components. The 500-row lead-plus-history batch completed in 294 ms within the 15-second transaction budget. Duplicate detection remains P2-05.

**Property import — Verified (2026-11-12):** [Property import specification](specs/property-import/spec.md) verifies Admin/Manager preview and atomic draft creation, rejects the whole batch on any invalid row, and shares CSV parsing/review mechanics with the delivered lead importer. Full checks/builds, migration/database verification and runtime inspection passed.

- [x] **P2-05** [Duplicate detection by phone number](specs/lead-duplicate-detection/spec.md) — Verified (2026-11-17): warn and allow after acknowledgement; backend canonical matching, permission-scoped CRM review and CSV v2 warnings. [Implementation plan](docs/superpowers/plans/2026-11-16-lead-duplicate-detection.md). Backend/frontend checks, migration verification, benchmark, runtime, responsive/native-200% zoom and final clean serial browser evidence passed.
- [x] **P2-06** [Hot, warm and cold lead tags](specs/lead-temperature-tags/spec.md) — Verified (2026-11-18): manual assessment with a Not assessed default, detail/list/pipeline presentation, scoped list/pipeline/export filters, activity history and backend-owned API contract; [implementation plan](docs/superpowers/plans/2026-11-17-lead-temperature-tags.md). Backend/frontend final checks and builds plus resumed disposable database verification passed. The browser matrix covers all 486 current cases exactly once: 419 passed and 67 expected skips, with no failures/missing/unexpected/duplicates; it combines an interrupted November 17 run and a resumed November 18 fresh-fixture run, and is not represented as one uninterrupted clean run. Responsive 320/390/768/1440px, native-200% at 1280 physical/640 CSS pixels, keyboard and clean runtime checks passed. No deployment or normal-database migration is claimed.

P2-05 adds duplicate checks and matching while preserving separate-lead creation: no merge, upsert, unique-phone constraint or silent skip. Deployment and normal-database migration remain separate operational work.

#### Reporting

**P2-07 — Verified (2026-11-18):** [Agent performance reporting specification](specs/agent-performance-reporting/spec.md), [backend-owned contract snapshot](docs/contracts/agent-performance-reporting.md) and [implementation plan](docs/superpowers/plans/2026-11-18-agent-performance-reporting.md) record the delivered read-only report. It reconstructs provable historical attribution for leads handled, first-Won outcomes and first recorded follow-up with sample/coverage counts. Admin/Manager compare all or one agent; Agents receive only their own historical aggregates. No deployment or normal-database migration is claimed.

- [x] **P2-07** [Agent performance report: leads handled, deals closed, response time](specs/agent-performance-reporting/spec.md)

#### Public property chatbot

- [x] **P2-08** [Public property chatbot](specs/public-property-chatbot/spec.md) with semantic FAQ search, live listing matches and inquiry handoff.

The chatbot can reuse public listing filters. P2-03 separately tracks matching properties to CRM leads.

### Phase 3 — Optional stretch features

**Release rule:** Consider these only after Phases 1 and the selected Phase 2 features are live. P3-01, P3-03 and P3-04 are locally verified, but no stretch deployment is authorized or verified by those local deliveries.

**P3-04 — Verified locally (2026-11-26):** [Record activity log](specs/record-audit-log/spec.md), its [local contract snapshot](docs/contracts/record-audit-log.md) and [implementation plan](docs/superpowers/plans/2026-11-26-record-audit-log.md) cover manager investigation of successful property/lead/viewing/task changes and committed imports. Admin and Manager have identical agency-wide read access, including Admin actions; Agents retain existing lead timelines. The feature uses explicit sensitive-field redaction and coverage start, with no historical backfill. Backend owns the authoritative contract in its repository. Backend and frontend quality gates, disposable migrations/database checks, API parity and dedicated browser checks passed. Its additive migration is applied to the original local database; deployment and production retention/backup decisions remain pending.

#### Extras

**P3-02 — Enabled locally; production activation pending (2026-12-14)** — The [private-document-uploads specification](specs/private-document-uploads/spec.md) and [implementation plan](docs/superpowers/plans/2026-12-14-private-document-uploads.md) cover client-approved reuse of personal files per enquiry, private transaction documents, review and access withdrawal. Frontend `bun run check` passed 576 tests and build; backend full Vitest passed 464 tests in 107 files, and the final reassignment regression, lint, build and type check passed. The normal development database was backed up with media and an empty private store, migrated and checked. A restricted private directory outside the workspace is enabled with portable ClamAV 1.5.5 signatures and qpdf 12.4.3. Desktop and mobile real-scanner flows passed two-sided uploads, staff sharing, rejection and replacement, reuse across two enquiries, independent withdrawal and cancellation, English/Arabic views and desktop 200% zoom. Signed-out document routes returned `401` with `no-store`. P3-02 remains unchecked pending transactional-email activation, production storage/backup approval and deployment.

**Proposed spec slugs, in checklist order:** `client-portal`, `private-document-uploads`, `deal-commissions`, `record-audit-log`, `arabic-english-localization`.

- [x] **P3-01** [Client portal: saved properties and read-only viewing appointments](specs/client-portal/spec.md)
- [ ] **P3-02** [Private document uploads (contracts, IDs)](specs/private-document-uploads/spec.md)
- [x] **P3-03** [Commission tracking per deal](specs/deal-commissions/spec.md)
- [x] **P3-04** [Activity log of who changed what](specs/record-audit-log/spec.md)
- [ ] **P3-05** [Arabic and English support](specs/arabic-english-support/spec.md)

Client access must be scoped to the client's own information. Contracts and IDs need private, authorized delivery rather than the existing public-image storage route. Arabic support requires translated content and right-to-left UI acceptance checks.

**P3-05 — Implemented locally; final manual acceptance pending (2026-12-09):** The [specification](specs/arabic-english-support/spec.md), [backend-owned contract](specs/arabic-english-support/contract.md) and [implementation plan](docs/superpowers/plans/2026-12-08-arabic-english-support.md) record English/Arabic public pages, client portal and staff CRM using `next-intl` 4.16.4, RTL layouts and manually maintained property translations. English URLs/data remain compatible; Arabic uses `/ar/...`, Arabic property fields are optional with explicit English fallback, and outbound email text/CSV v1 remain English. Frontend API parity, lint, formatting, typecheck, production build and 555 unit tests in 78 files, plus backend lint, formatting, typecheck, build and 438 tests in 102 files passed. The migration is applied only to a preview database copy; the normal database hash matches its backup and has no Arabic columns. Scoped browser evidence covers desktop/mobile critical flows, import regressions, reviewed Arabic responsive/native-zoom captures and a clean active Arabic Contact runtime inspection. The broader 580-case run was aborted for fixture/runtime limits and is not claimed as clean. P3-05 remains unchecked pending explicit comprehensive manual Arabic-copy and interaction review; deployment, normal-database activation and live SMTP verification are not claimed.

**P3-03 — Verified locally (2026-12-07):** [Deal commissions specification](specs/deal-commissions/spec.md) and [implementation plan](docs/superpowers/plans/2026-12-07-deal-commissions.md) cover explicit deals from Won leads, agency receipts, full-collection-gated agent payments, correction chains, exact filtered summaries and role-redacted Agent records. Backend full checks passed with 430 tests in 100 files; frontend full checks passed with 502 tests in 70 files and a production build. The clean commission Playwright run passed 10/10 after the tablet card/table breakpoint repair; a later 12-case review matrix had two ambiguous-selector failures, followed by a focused passing desktop/mobile replay of those cases. A consistent backup preceded applying all five pending additive migrations to the original local database; its pre-existing row fingerprints/counts were unchanged, `foreign_key_check`/`db:check` passed, and normal servers were restarted and health-checked. Deployment remains unverified. The broader 22-case portal/commission matrix was not clean in one run because of portal capability timeouts and a shared visual-QA account limit.

**P3-01 — Verified locally (2026-11-30):** [Client portal specification](specs/client-portal/spec.md), [local contract mirror](docs/contracts/client-portal.md) and [delivery plan](docs/superpowers/plans/2026-11-27-client-portal.md) cover isolated verified client accounts, saved properties and invitation-linked read-only appointments. Agents invite from assigned leads; Managers/Admins from any lead. Backend quality checks (417 tests), fresh/populated disposable migrations and `db:check`; frontend API parity and quality checks (487 tests plus production build); focused desktop/mobile browser acceptance (15 passed with three intentional duplicate skips) and native 200% review passed. The broader 102-case attempt is not claimed as clean; its six failures have passing focused replays. Its additive migration is applied to the original local database. Live SMTP/provider inbox testing, deployment, commit and push remain separate.

### Original delivery checklist — Portfolio delivery

These five source items remain separate so they do not disappear from tracking or imply that a real production client needs demo credentials.

**Proposed spec slug:** `release-and-demo-delivery`.

- [ ] **D-01** Deploy the public site and the CRM live
- [ ] **D-02** Add a demo login for each role
- [ ] **D-03** Label it clearly as a demo with sample data
- [ ] **D-04** Take screenshots of the main screens
- [ ] **D-05** Write a short case study: problem, what you built, result

Foundation smoke-test screenshots do not complete D-04: capture the delivered business screens for the release. Deployment of the Phase 1 release does not depend on finishing optional Phase 3 work.

---

## ✅ Acceptance Criteria

**Functional**

- [ ] **Phase 1 release:** P1-01 through P1-30 are verified and the public website and CRM are deployed.
- [ ] **Phase 2 initial release:** Selected locally verified enhancements are production-migrated, activated and live, with the documented operational gates satisfied; the remaining locally verified enhancements stay tracked for staged activation.
- [ ] **Phase 3 delivery:** Each separately selected stretch feature has verified acceptance before being marked complete; optional unselected work remains unchecked.
- [ ] **Demo delivery, if applicable:** D-01 through D-05 are verified for the portfolio/demo release.

**Non-functional** (performance, security, accessibility, reliability)

- [ ] Each delivered slice enforces its server-side permissions and avoids leaking private data.
- [ ] Delivered screens have verified responsive, keyboard, loading, empty and error states.
- [ ] Feature specs define proportionate performance and reliability expectations, with passing checks and evidence.
- [ ] API contracts, migrations, configuration and documentation agree with the delivered behavior.

---

## 🧪 Validation Plan

**Manual tests**

- Verify each feature's user flow across public website and CRM as applicable, including role boundaries and failure states.
- For the first complete business flow, publish a property, submit an inquiry, assign the resulting lead and record agent follow-up.
- Review mobile layouts and feature-specific privacy before checking items off.

**Automated tests**

- Add meaningful backend boundary/business tests and frontend/browser tests with the feature, based on its spec.
- Run affected repository lint, formatting, type checks, tests and builds; run cross-repository smoke tests for integration changes.
- Check roadmap coverage against the original HTML checklist whenever reorganizing it. Preserve stable IDs and every source item.

**Rollback / mitigation**

- Keep feature deliveries independently reviewable and record migration and rollback procedures in their specs.
- Do not mark a partially delivered item verified. Reopen its checkbox if a regression invalidates acceptance and record the affected evidence.

**Delivery record**

- **2026-10-21 — Foundation verified:** Existing foundation specs contain verification evidence. No Phase 1–3 checklist item or delivery item had been completed at this point.
- **2026-10-22 — Staff authentication verified:** P1-01 and P1-02 completed through the [staff authentication and roles specification](specs/staff-authentication-and-roles/spec.md). Evidence: frontend `bun run check` (38 tests), backend `bun run check` (34 tests across 11 files), real SQLite migration and database check, 26 real desktop/mobile browser tests, and six live browser lifecycle checks for deleted, expired and disabled sessions, password reset, current role changes, and outage recovery. P1-03 remains pending.
- **2026-10-22 — Login form refactor verified:** The delivered P1-01 form now uses React Hook Form, Zod and local Base Nova field/input primitives without changing the native authentication protocol. Evidence: frontend `bun run check` (39 tests), backend `bun run check` (34 tests across 11 files), and 28 real desktop/mobile browser tests, including same-tick duplicate submission and held request/navigation transitions. P1-03 remains pending.
- **2026-10-26 — Lead management verified:** P1-03–P1-09, P1-16 and P1-20–P1-22 completed through the [lead-management specification](specs/lead-management/spec.md). Evidence: frontend 122 unit tests in 21 files and production build passed; backend 78 tests in 20 files, SQLite migration and database check passed; browser regression passed 96 tests with 4 existing conditional viewport skips, plus focused lead coverage 18/18 and supplemental desktop/mobile search normalization checks 2/2. Production deployment is not claimed; real-customer collection requires operator-approved privacy/retention wording and trusted ingress configuration.
- **2026-10-26 — CRM route guard/loading maintenance verified:** [CRM route guard and scoped loading](specs/crm-route-guard-loading/spec.md) adds the cookie-presence CRM Proxy gate and scoped account/list loading without completing a roadmap item or changing Express contracts. Evidence: API contract generation, lint, typecheck, 138 unit tests and the final production build passed; the final combined desktop/mobile browser suite passed 97 tests with one conditional skip. Production HTTPS cookie topology remains unverified.
- **2026-10-23 — Frontend data/forms maintenance verified:** The [data/forms refactor specification](specs/frontend-data-and-form-refactor/spec.md) records separated property API/read/mutation modules, authenticated Server Actions for existing property writes, shared form controls, hydration readiness and streamed CRM results. This is maintenance of delivered property workflows, not a new roadmap feature; checklist IDs and completion states are unchanged. Evidence: `bun run api:check`, lint, format check, typecheck and production Webpack build passed; 75 unit tests in 11 files and 44/44 desktop/mobile fixture browser tests passed. Production HTTPS/secure-cookie browser topology remains unverified.
- **2026-10-27 — Sales pipeline verified:** P1-10 completed through the [sales-pipeline specification](specs/sales-pipeline/spec.md). Frontend API drift, lint, formatting and type checks passed with 142 unit tests in 26 files and an isolated production Webpack build. Backend `bun run check` passed with 78 tests in 20 files, including its build. The full isolated desktop/mobile browser regression passed 140 tests with 6 conditional viewport skips (146 total); focused pipeline coverage passed 20 tests with 2 mobile skips for desktop-only dragging. Coverage includes pointer and keyboard drag/cancel, terminal confirmation, conflicts, role ownership/reassignment, pagination/retry, held reads, lost save responses and session loss. Layouts were checked at 320, 390, 768 and 1440px; desktop/mobile screenshots were visually reviewed. Next.js DevTools confirmed an active pipeline browser session with no configuration or session errors. Existing Express lead contracts and authorization remain authoritative; no API/schema change or production deployment is claimed.
- **2026-10-27 — Public contact and agent pages verified:** P1-17 completed through the [public contact and agent pages specification](specs/public-contact-and-agents/spec.md). Backend `bun run check` passed with 90 tests in 22 files and a production build; frontend API drift, lint, formatting, typecheck, 166 unit tests and an isolated production Webpack build passed. The final isolated sequential browser suite passed 161 tests with 7 intentional project-specific skips (168 total), and focused desktop/mobile receipt and validation-summary focus coverage passed 4/4. Coverage includes public-to-CRM assignment/Agent visibility, idempotent retries, held writes, edit-as-new, shared rate limits, 404/503 distinctions, portrait fallback, accessible names/focus, keyboard navigation, four viewport widths, 200% text and reduced motion. Final desktop/mobile screenshots were reviewed with all fictional portraits loaded; runtime inspection reported no configuration or session errors. This verifies the fictional demo delivery only: real contact facts, profile/portrait approvals and live inquiry wording remain required before real-business publication.
- **2026-10-27 — Review remediation evidence:** No roadmap feature or checklist state changed. Frontend API drift, lint, formatting, typecheck, 199 unit tests in 34 files and an isolated production build passed; backend `bun run check` passed with 94 tests in 23 files. Focused browser regressions confirm canonical whitespace phones, full pasted phone preservation, unknown-mode Contact copy, saved-receipt recovery and outcome-accurate pipeline announcements. Runtime inspection confirmed the expected checkout and a 390px Contact probe with no configuration or session errors, without submitting against the user dev server. The full browser run reported 163 passed, 8 intentional skips and one pointer-cancel test synchronization failure. After correcting the test to wait for settled drop-animation geometry and verify an active drag before Escape, that case passed three consecutive isolated reruns. All 164 applicable browser cases are covered across these runs; a single clean full-suite rerun is not claimed. The real-business publication gate remains unchecked.
- **2026-10-29 — Viewing management verified:** P1-23–P1-25 completed through the [viewing management specification](specs/viewing-management/spec.md). Backend `bun run check` passed with 105 tests in 28 files; additive migration and database checks passed, including a populated disposable upgrade and a backed-up local development upgrade. Frontend API drift, lint, formatting, typecheck, 218 unit tests in 39 files and an isolated production build passed. Two final-source browser runs passed with no failures: the viewing suites passed 34/34 desktop/mobile cases in 3.7 minutes, covering booking, rescheduling, cancellation, feedback, receipt recovery, reassignment, pagination, Dubai display in an America/New_York browser, dirty/pristine refresh guards and 320/390/768/1440px layouts; the remaining existing suites passed 165 cases with 9 conditional project/viewport skips in 12.9 minutes. Together, the runs cover 199 passing cases, 9 skips and 208 registered cases, and are not represented as one combined suite. Live runtime inspection confirmed `/crm/viewings` in the expected checkout with no configuration or session errors.
- **2026-10-29 — Follow-up tasks verified:** P1-26/P1-27 completed through the [follow-up-tasks specification](specs/follow-up-tasks/spec.md). Backend `bun run check` passed with 119 tests in 33 files; fresh/populated migration checks and an additive local-database backup/upgrade passed without inferred tasks. Frontend API validation, lint, formatting, typecheck, 241 tests in 45 files and an isolated task build passed. All 36 task cases have passing evidence across a 35/36 worker run plus unchanged exact-timestamp and repeated responsive serial reruns (2/2); this is not represented as one clean 36/36 run. The unchanged serial legacy browser regression passed 199 cases with 9 conditional viewport/project skips and no failures in 16.8 minutes; earlier high-concurrency worker load/router initialization failures were not reproduced and every affected case passed serially. Runtime inspection confirmed `/crm/tasks` in the expected checkout with no configuration/session errors. Final desktop/mobile form, list and detail review passed at 320/390/768/1440px with no overflow. No commit, push or deployment is claimed.
- **2026-10-29 — Agency dashboard verified:** P1-28–P1-30 completed through the [agency dashboard specification](specs/agency-dashboard/spec.md). Backend `bun run check` passed with 126 tests in 35 files, including aggregate authorization, Dubai-boundary, consistency and WAL-snapshot coverage; frontend `bun run check` passed with 271 tests in 46 files. The final dedicated dashboard suite passed 16/16 desktop/mobile cases with no skips or failures, refreshed screenshots and clean runtime diagnostics; [visual QA](design-qa.md) found no P0/P1/P2 findings. The revised pipeline session case passed six focused repeats. Legacy browser evidence covers every active case across two non-clean parallel runs; the dashboard specification records the timing/sign-in-cache limitation and does not claim a single clean full legacy run.
- **2026-11-03 — Compact CRM property inventory toolbar delivered with verification limitations:** [Repository-local specification](specs/crm-property-inventory-toolbar/spec.md). The frontend-only `/crm/properties` presentation now has compact local header spacing, search/sort/Apply controls, retained inline advanced filters and URL-derived applied chips; existing sidebar, table, shared components, public pages and Express contracts are unchanged. API drift validation, lint, route type generation/typecheck, 288 unit tests in 46 files, a production Webpack build, and the final disposable-fixture toolbar/properties run (40 passed, 2 intentional native-zoom skips) passed. Normal-runtime inspection confirmed the expected checkout and an authenticated properties session with no configuration/session errors; desktop/320px/390px captures were reviewed. Native 200% browser zoom remains unverified because bundled Chromium could not launch and Edge lacks the tested Chromium setting. The full format check does not pass because of 85 pre-existing CRLF-only differences; scoped changed files pass. No checklist item changes; Phase 1 remains 28/30 verified.
- **2026-11-03 — Shared CRM workspace presentation delivered with verification limitations:** The [repository-local specification](specs/crm-workspace-presentation/spec.md) records the frontend-only compact presentation for Properties, Leads, Tasks and Viewings: opt-in shared headers, toolbars/chips, tables/status badges, numbered pagination and calendar styling. Existing feature queries, permissions, roles, pipelines, embedded lead panels, sidebar, public pages and Express contracts are unchanged. Frontend API drift, ESLint and type checks passed; 297 unit tests in 47 files and an isolated Webpack production build passed. Browser evidence is intentionally split: the final targeted run passed 34 cases with three intentional mobile drag skips and one Fast Refresh-affected mobile debounce observation; a frozen mobile debounce rerun passed; and the complete mobile Viewings suite passed 10/10. All eight new workspace cases and targeted legacy regressions passed across those runs; saved 1440px, 390px and 320px captures were reviewed, while 768px was browser-tested without a saved capture. Restored normal-runtime inspection confirmed the expected frontend at port 3100 with backend health at port 4311, an authenticated Properties view with 15 demo records and no configuration/session errors. Native 200% browser zoom remains unverified because bundled Chromium could not spawn and Edge did not expose `#zoomLevel`. The full formatter still reports 79 inherited CRLF-only differences, although their normalized content passes Prettier and changed files are formatted. No checklist item changes; Phase 1 remains 28/30 verified.
- **2026-11-03 — Sales pipeline workspace header and toolbar delivered with a formatter limitation:** [Repository-local specification](specs/crm-pipeline-toolbar/spec.md). `/crm/leads/pipeline` now reuses the compact workspace header, toolbar and chips while retaining the board, cards, stage pagination, drag/drop, sidebar, public pages, permissions and Express contracts. The disposable-fixture browser run passed 31 cases with three intentional mobile pointer/keyboard-drag skips (34 registered), covering Pipeline behavior and the new filter presentation in both projects, Leads desktop/mobile filters and debounce, and public smoke coverage. Frontend API drift, lint, TypeScript and 297 unit tests in 47 files passed; the current-source isolated Webpack production build passed. Restored normal-runtime inspection confirmed the expected checkout and authenticated Pipeline page with enabled search/filter/sort, a drag handle and no configuration/session errors. The full formatter has 77 inherited CRLF-only differences with normalized content passing Prettier; changed files pass scoped formatting. No checklist item or Phase 1 completion count changes.
- **2026-11-03 — Compact CRM overview delivered with a formatter limitation:** [Repository-local specification](specs/crm-overview-compact/spec.md). `/crm` now uses the shared compact header and shorter four-card metric row, while preserving existing metrics, graphs, calculations, refresh behavior, role scope, sidebar, warm ivory background, public pages and Express contracts. Full ESLint and TypeScript checks, 297 unit tests in 47 files and the current-source isolated Webpack production build passed. An authenticated native browser verified four correct metrics, both unchanged graphs, usable controls and Refresh timestamp progression; 1440/768/390/320px checks found no page overflow and measured 119.6px cards. Runtime metadata identified the expected checkout and active `/crm` session with no configuration/session errors. The full formatter has 77 inherited CRLF-only differences with normalized content passing Prettier; changed files pass scoped formatting. No checklist item or Phase 1 completion count changes.
- **2026-11-03 — Compact CRM account popover delivered with a formatter limitation:** [Repository-local specification](specs/crm-account-popover/spec.md). The expanded/collapsed staff account trigger now opens one non-modal Base UI popover with identity, sign-out and existing retry/error feedback; existing provider/session/sign-out behavior, navigation, mobile drawer, public pages and Express contracts are unchanged. All 33 runnable authentication cases passed across split final runs with three intentional desktop-only skips, covering popup keyboard/outside/Escape behavior, focus return, mobile nested interaction, long names, retry and pending/duplicate sign-out flows. API drift, lint, TypeScript, 297 unit tests in 47 files and the current-source production build passed. Restored authenticated normal runtime confirmed expanded/collapsed popovers, no overlay/blur, Escape focus return and restored sidebar state with no configuration/session errors. Scoped formatting passed; the full formatter has 76 inherited CRLF-only differences with normalized content passing Prettier. No checklist item or Phase 1 completion count changes.
- **2026-11-03 — CRM account popover footer stability correction:** [Repository-local specification](specs/crm-account-popover/spec.md). Wrapping the account slot as one sidebar-footer item prevents Base UI focus-guard siblings from triggering footer `space-y-4` and moving the account/View website controls when the popup opens. Native normal-runtime geometry checks recorded identical open/closed positions in collapsed and expanded sidebars; the focused existing desktop assertion now covers both states. Fresh lint, TypeScript, 297 unit tests in 47 files and the current-source isolated production build passed. This wrapper-only correction does not claim a fresh full authentication browser suite; existing authentication evidence remains historical. No API, session/sign-out, sidebar behavior, public-page or backend change, checklist item or Phase 1 completion count changed.
- **2026-11-04 — Phase 1 regression stabilization remains in verification:** The [Phase 1 public-completion specification](specs/phase-one-public-completion/spec.md) records a dedicated gallery Manager fixture, an event-ready hover-animation sampler, DOM-ready singleton-heading public-route assertions, long-location wrapping at 320px/390px, and tracked frontend LF checkout rules. The initial stabilized isolated serial run passed 322 cases with 65 intentional skips; its only failure was a transient duplicate Contact `h1` during streaming, and all five original failures passed. The final Contact/Tasks readiness test then passed four serial repetitions. API drift, lint, 297 unit tests, TypeScript and isolated build passed; the formatter now reports only an unrelated untracked review document. The final clean serial rerun remains pending. No checkbox changes: Phase 1 remains 28/30 verified.
- **2026-11-05 — Review remediation verified before Git delivery:** [Phase 1 review remediation](specs/phase-one-review-remediation/spec.md) verifies the selected gallery-title, property-inquiry recovery, shortcut reliability, production relay and transaction-scoped current-staff fixes. The initial valid serial attempt exposed two-photo gallery autofocus scrolling Close from view; its minimal focus fix passed focused coverage. Backend `bun run check` passed with 132 tests in 35 files; frontend final `bun run check` passed API validation, lint, formatting, typecheck, 297 unit tests in 47 files and build; the fresh serial run passed 341 cases with 65 intentional skips and no failures (406 registered), and the separate exact-data dashboard run passed 16/16. Guarded normal runtime on the actual port-3100 checkout had no browser/DevTools errors; it used normal backend public reads only, not mutation verification. Both candidates are dirty and identified in the remediation spec by HEAD plus reviewed source/test/config digest; no commit, push or deployment is claimed. P1-14/P1-18 and F08 remain unchecked; Phase 1 remains 28/30 verified.
- **2026-11-06 — Public property chatbot verified:** P2-08 is delivered as an opt-in demo through the [public property chatbot specification](specs/public-property-chatbot/spec.md). Backend lint, typecheck and build passed with 151 tests. Frontend API drift, lint, type generation, typecheck and 300 unit tests passed. The isolated production Webpack build produced 18 static outputs. Six targeted desktop/mobile browser cases passed against a disposable Express/SQLite fixture with deterministic provider adapters, including 320px layout, duplicate suppression, Escape focus return, annual-rent inquiry handoff and outage draft preservation. A bounded live OpenRouter smoke indexed five 2048-dimensional FAQ vectors and returned a sourced FAQ answer plus an eligible two-bedroom listing using the configured NVIDIA defaults. The feature remains disabled by default; real-business publication requires approved FAQ content and visitor-data wording, trusted ingress and an operations decision for provider availability and multi-instance quotas.
- **2026-11-09 — CRM property matching verified locally:** [P2-03](specs/property-matching/spec.md) adds an authorized, read-only lead detail search for published and available listings with shareable links. Frontend quality checks and build passed with 301 tests; backend lint, typecheck and build passed with 154 tests. Six targeted desktop and mobile browser cases passed, and an authenticated isolated preview had no browser or Next DevTools errors. Backend formatting passed with automatic end-of-line detection because the stock check flags inherited Windows checkout differences. Deployment remains pending.
- For later deliveries, append the date, checklist IDs, actual feature-spec links, verification evidence and any remaining gaps.

---

## ⚠️ Risks & Open Questions

**Risks**

- **Risk:** Partial UI or infrastructure is mistaken for a completed feature — _Mitigation:_ leave the original item's checkbox unchecked until its full acceptance is verified.
- **Risk:** Separate repositories drift on API contracts or progress — _Mitigation:_ use backend-owned contracts, repository-local specs and this single master roadmap.
- **Risk:** Phase 1 grows into a single large implementation — _Mitigation:_ deliver the proposed flow in small verified slices while retaining the complete release checklist.
- **Risk:** SQLite or local disk is replaced without migrating data — _Mitigation:_ specify and test the migration separately when needed.

**Open questions** _(blockers for implementation of the relevant feature, not for saving this roadmap)_

- **Staff access:** What can Managers and Agents create, edit, assign, archive or delete? Who manages staff accounts?
- **Properties and leads:** Confirm sales/rentals scope, draft/publish behavior, delete/archive rules and how repeat inquiries or interest in multiple properties should be represented.
- **Pipeline and reports:** What event means Won, how is conversion calculated, and what timestamps define agent response time?
- **Phase 2 release:** Confirm the production activation order and owners for the locally verified features. WhatsApp remains excluded from P2-01; decide its scope only if it is separately prioritized.
- **Later release scope:** Confirm production versus portfolio delivery, hosting, language needs, and the requirements for each selected Phase 3 feature when it is prioritized.

- **2026-10-27 — Shared-code naming maintenance verified:** [Shared-code naming and ownership](specs/shared-code-naming/spec.md) moves common transaction, HTTP and search helpers out of property-owned modules, separates LoadingState from skyline artwork and explicitly names PropertyInquiryCard. All imports and current documentation are reconciled. Frontend API drift, lint, formatting, TypeScript, 199 tests in 34 files and isolated production build passed; backend complete quality checks passed with 94 tests in 23 files, production build and disposable database verification. Isolated desktop/mobile smoke coverage passed 11 tests with one intentional mobile skip. Fresh scoped review found no actionable findings. No roadmap checklist state or real-business publication gate changed.

- **2026-10-27 — Pipeline drag-stability correction verified:** The [sales-pipeline specification](specs/sales-pipeline/spec.md#drag-stability-correction--2026-10-27) records atomic stage refresh, removal of the conflicting drop animation, stable board/card status space and post-commit focus without scrolling. The 1480×807 forward/return regression stays within 2px for board height, viewport position and both scroll measurements; three consecutive final geometry/focus runs passed. Frontend API drift, lint, formatting, TypeScript, 199 unit tests and isolated production build passed. The complete pipeline suite passed 21 tests with three intentional mobile skips. Scoped review and active pipeline runtime diagnostics were clean. No API/schema/authorization, milestone checklist or real-business publication gate changed.
- **2026-11-13 — CSV import/export verified:** P2-04 is complete through the historical export slice and the verified property/lead import specifications. Backend full checks passed (53 files / 263 tests); frontend full checks passed (56 files / 389 tests). Fresh/populated migrations and disposable database checks passed. Focused browser evidence covers 32 functional cases across lead import, property import, manual/public leads and export, plus active-page runtime inspection; settled lead-import visual captures at 1532px, 390px and 320px were reviewed. The additive lead-import migration was applied to the normal local database on November 13 after a consistent backup and passing database check; retained before/after evidence recorded unchanged existing counts. That dated local evidence is not current-database verification or a production-deployment claim; production remains unverified.

- **2026-11-16 — Review recovery remediation verified:** [Review recovery remediation](specs/review-recovery-remediation/spec.md) corrects malformed CRM record recovery, property-import preview guidance and unused lead receipt-option calls without changing API, persistence, permissions, configuration or checklist state. Backend `bun run check` passed with 53 files / 263 tests and build; frontend `bun run check` passed API parity, lint, formatting, route types, 57 files / 403 tests and webpack build. Fresh targeted browser suites passed 30/30 cases (record recovery 4, property import 8, lead import 10 and CSV export 8); isolated runtime diagnostics were clean and an independent scoped audit found no actionable finding. The full browser matrix and production conditions were not exercised; production secret/media-origin issues remain outside scope.
