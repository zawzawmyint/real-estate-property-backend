# 🗂️ P3-02 — Private document uploads

> **Goal:** Let clients share selected personal document versions with individual enquiries and exchange transaction files with authorized staff.

---

## 🎯 Objective

Complete the document collection workflow for contracts and IDs. Preserve client choice across multiple agents and prevent access from surviving a revoked relationship. **Implemented locally on 2026-12-14.** See the [feature specification](../../../specs/private-document-uploads/spec.md) for test evidence and remaining activation checks.

---

## 📦 Scope

**In scope**

- Personal library, lead-specific requests, consent, staff submissions, review, reminders, replacements and revocation.
- Lead and deal records, explicit outbound sharing, signed returns, audit events and notifications in the English and Arabic product.

**Out of scope**

- Automated identity verification, e-signatures, public links, scheduled reminders, bulk handling and production activation.

---

## ⚙️ Assumptions & Constraints

**Technical**

- Express owns authorization, storage and persistence. Preserve existing SQLite, separate client and staff sessions, public media and the 6 MB Server Action limit.
- Uploads allow up to five PDF/JPEG/PNG files per version, 10 MiB each and 25 MiB total.

**Product / Business**

- Clients approve reuse per enquiry and version. Staff acceptance applies to one request. Assignments can change. Downloaded copies cannot be recalled.
- Start with synthetic data. Proposed closed-lead access and retention require review before live use.

**Dependencies**

- [Portal links](../../../specs/client-portal/spec.md), [deal visibility](../../../specs/deal-commissions/spec.md), [activity log](../../../specs/record-audit-log/spec.md), existing CRM notifications and transactional email.

---

## 🧩 Proposed Approach

- Follow the [local feature specification](../../../specs/private-document-uploads/spec.md) and [API contract](../../../specs/private-document-uploads/contract.md). Backend owns the contract. Keep the frontend snapshot aligned.
- Add Document, DocumentVersion, DocumentFile, DocumentRequest and DocumentAccessGrant to backend/prisma/schema.prisma. Bind access to the current accepted invitation, lead and immutable version. Resolve the current agent on every request.
- Add backend/src/modules/documents with thin routes, controller, service and repository. Stage files outside public media, validate and scan, finalize, then commit references, audit and notification intents together. Extend client-portal, leads, deal-commissions, audit-log, notifications and email at the existing transaction boundaries.
- Define client and staff routes under /api/v1/client/documents and /api/v1/staff/leads/{leadId}/documents in a new backend/docs/api/private-document-uploads.openapi.yaml. Integrate with existing OpenAPI generation and frontend parity checks.
- Add frontend/src/features/documents, integrate leads/crm/lead-detail.tsx and client-portal/account-nav.tsx under frontend/src/features, and add frontend/src/app/[locale]/(public)/portal/(account)/documents/page.tsx. Use scoped streaming handlers under frontend/src/app/api/v1 for file transfer.

---

## 🚀 Execution Plan

1. **Establish permissions** — _(role: backend)_ — Define OpenAPI, additive migration, authorization tests, private storage configuration and disabled-by-default behavior. Prove cross-lead denial and upgrade safety before handling files.
2. **Deliver private library uploads** — _(role: fullstack)_ — Build bounded staging, scanning, recovery, versioned storage, authenticated delivery and localized portal library. Verify two-sided ID upload and denial to every staff role before sharing.
3. **Collect and review** — _(role: fullstack)_ — Deliver CRM requests, invitation handoff, personal reuse, on-behalf upload, review and replacement. Add corresponding audit events and notifications with each operation.
4. **Control sharing** — _(role: fullstack)_ — Add manage access, reassignment, unlink and closure handling, deal checks, agency sharing, withdrawal and signed returns. Prove revocation and concurrent mutation behavior before enabling staff access outside isolated tests.
5. **Verify delivery** — _(role: fullstack)_ — Rehearse migration and restore, run both quality gates and integration checks, reconcile specs, operational docs and roadmap evidence. Keep P3-02 unchecked until all acceptance criteria pass.

---

## ✅ Acceptance Criteria

**Functional**

- [ ] One client reuses a version with two agents. Each reviews independently. A third agent is denied. Revoking one grant preserves the other.
- [ ] Reassignment transfers only eligible rights. Unlink, relink, closure and reopening never resurrect grants. Staff uploads do not populate the client library.
- [ ] Review, rejection, replacement, reminders, agreement sharing, withdrawal and signed return work end to end with correct audit and notification recipients.

**Non-functional** (performance, security, accessibility, reliability)

- [ ] Every file route enforces current authorization and private delivery. Invalid uploads, outages and races leave no readable partial files, stale grants or duplicate side effects.
- [ ] English and Arabic workflows support mobile, keyboard and zoom. Existing public images, client appointments and CRM permissions pass regression checks.

---

## 🧪 Validation Plan

**Manual tests**

- Exercise a linked client, unrelated client, three agents, Manager and Admin. Inspect reassignment in two sessions, stale previews, private links, rejection copy, captured email and redacted audit events.
- Check desktop, mobile, RTL, keyboard and 200% zoom using synthetic records. Verify normal runtime identity and active-page diagnostics.

**Automated tests**

- Run bun run check in each repository, backend bun run db:check against fresh and upgraded fixtures and frontend bun run test:e2e against disposable Express on port 4311.
- Test file bounds, spoofed content, scanner outage, interrupted writes, retries, simultaneous review/revocation, relink, notification suppression and backup restore. Retest current portal, deal and listing workflows.

**Rollback / mitigation**

- Disable routes, UI and document delivery jobs. Preserve grants, history and private files with a consistent database backup. Reconcile access before reactivation. No destructive schema rollback.

---

## ⚠️ Risks & Open Questions

**Risks**

- **Risk:** A stale session exposes a file — _Mitigation:_ verify the current link, resource, role and grant before streaming and at mutation commit.
- **Risk:** Sensitive files survive failed writes — _Mitigation:_ bounded quarantine, orphan reconciliation and tested restore.

**Open questions** _(blockers for implementation)_

- No blocker for synthetic-data development. Before production, agree retention and purge periods, closed-deal access, storage quotas, encryption and backup ownership, and the scanning service.
