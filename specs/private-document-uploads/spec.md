# P3-02 — Private document uploads

Status: Implemented locally on 2026-12-14; production activation pending. [Implementation plan](../../docs/superpowers/plans/2026-12-14-private-document-uploads.md).

## Goal

Let a verified client reuse a specific copy of an ID across enquiries they choose. Give staff the files needed for their current transaction without exposing the rest of the client's library.

## Scope and exclusions

- Include personal documents, lead or deal records, collection, explicit sharing, review, replacement, reminders, access history and revocation. Support English and Arabic screens.
- Exclude automatic matching by email, global verification, public links, OCR, electronic signing, scheduled reminders, bulk export and arbitrary deletion. Verification means staff acceptance for one request. Retention and purge rules require an agency decision before real records are stored.

## Behavior and contracts

The [proposed API contract](contract.md) defines the wire format. Extend [portal links](../client-portal/contract.md), [deal permissions](../deal-commissions/contract.md) and [audit coverage](../record-audit-log/contract.md) without widening their existing projections.

### Ownership and lifecycle

- Personal files belong to one verified client. Transaction files belong to one lead and optionally its deal. Never reuse a transaction file across leads. Staff uploading for a request create a lead-only submission with staff attribution, never a client library item or consent on the client's behalf.
- Use the current ClientLeadLink.acceptedInvitationId as the link generation. Snapshot its value on each client-facing request and share. After unlinking, invalidate open requests, shares and personal grants atomically. Relinking, even to the same account, never restores them. Keep the client's personal original private. Keep agency transaction records separately with restricted history.
- Agents require live assignment to an active lead. Admins and Managers can manage any active lead. Nobody on staff may search a library or see unrelated grants, names, counts or verification history. Even managers need a valid grant to read personal files. For deal attachments additionally require existing deal visibility and a matching lead and active deal. Deal credit alone grants no lead access. Never expose commission fields to the portal.
- Reassignment preserves lead grants and review state. Remove the old agent's access on the next request, including stale file links, and notify the linked client. It always invalidates outstanding client confirmation revisions and retires their notification intents; when documents are disabled this suppresses email rather than deferring it. An unassigned active lead is managed by management. Recheck current rights on every operation, before upload parsing and again at commit or before streaming. Previously downloaded copies cannot be recalled.
- Proposed conservative closure rule pending retention decisions: Lost or Won ends agent access, open requests, personal grants and outbound shares. Only Admin/Manager can read retained lead transaction records, subject to deal checks. Reopening never restores old permissions. Deal void or correction ends affected shares and freezes old records for management. Keep document state independent of pipeline, payment and commission calculations.
- One request per selected type, grouped for notification. Awaiting upload → pending review → verified or rejected. Rejected → pending review with a replacement. Cancel any unfinished request and withdraw access to its submission. A personal revocation immediately invalidates staff access including previews and verified status. Reopen a still-required active request as awaiting upload. Preserve redacted history. An optional due date is overdue after that Dubai calendar day only while awaiting client action.
- Pin each submission to an immutable version. Replacing a library item creates a new version without changing prior grants. Show existing grants across versions. Replacing a rejected submission ends its old grant for that request only. Keep one active submission per request and independent decisions across requests. A transaction record with an active client share must have that share withdrawn before replacement; cancellation or supersession withdraws the associated submission and all active shares.

### Persistence and file handling

- Additive SQLite models cover document ownership, immutable versions/files, requests, access grants, receipts and decisions. They enforce ownership, unique version numbers, active grant uniqueness and state transitions transactionally.
- Use a private directory outside all static, public upload and repository roots. Reject overlapping paths at startup when enabled. Use generated keys, restricted filesystem access and matching database/file backups. Never mount a public route or accept paths. Stage files privately with bounded streaming, validate actual file structure, reject malformed, encrypted or active PDFs, enforce image decode limits and scan before release. Fail closed if validation or scanning is unavailable. Use harmless test fixtures and a controlled scanner substitute locally. Select and verify the production scanner before activation.
- Publish only complete clean batches. Finalize immutable files before committing references. Clean failed stages and reconcile orphaned keys after crashes with a grace period and a fresh reference check. Never delete referenced versions during recovery. Missing files return an unavailable error and raise an operational alert.
- Write redacted audit events for collection, submissions, decisions, shares, revocations, cancellations, reminders, access transfers and authorized preview/download starts. Include actor realm, action, opaque references and time. No document contents, filenames, storage keys, messages or rejection text in audit, logs, analytics or mail. Record private library actions without exposing library inventory in the agency audit view. Commit mutations, audit and notification intents together. Gate file release on recording access.
- Use existing CRM notifications for submissions, replacements and completion. Notify current authorized management when unassigned. Use transactional email for requests, reminders, rejection, outbound shares, reassignment and completion. Send one completion per transition to all non-cancelled requests verified with at least one verified. Recheck link, recipient and state before dispatch. No attachments or bearer links. Keep existing English mail scope. Mail failure must not roll back a successful submission.

## Acceptance criteria

- [ ] One client shares one version to two leads. A third agent cannot discover it. Verification on one request leaves the other pending. Revoking either share leaves the other usable.
- [ ] Reassignment, disabling staff, unlink/relink, closure, reopening and deal correction enforce the rules above on lists, metadata, previews, downloads, pending writes and queued mail.
- [ ] Staff submissions and signed agreements stay transaction-specific. Client access to agency uploads requires explicit sharing. Two-sided uploads are atomic and retain correct actor attribution.
- [ ] Concurrent review, replacement, replay and revocation cannot restore obsolete access or duplicate events. No private bytes or metadata appear on public routes.
- [ ] Invalid files, scan outages, missing objects, interrupted uploads and failed database writes leave no readable partial set. Audit and delivery records pass redaction checks.

## Validation

Exercise both session realms, stale links, two simultaneous assignments on different leads, unrelated accounts, role changes during streaming setup, exact size boundaries, quota exhaustion and restart cleanup. Run backend checks, fresh and populated disposable migrations, foreign key and database checks, backup restoration and integrated browser flows in the plan.

## Delivery evidence, risks and rollout

Backend full Vitest passed 464 tests in 107 files with isolated Redis. The final disabled-reassignment regression and focused private-document/lead tests passed, along with lint, build, type checking and repository Prettier using the inherited Windows-compatible line-ending setting. Fresh and populated disposable migrations, a matched synthetic SQLite/private-file restore and `scripts/check-database.ts` passed. Frontend `bun run check` passed 576 tests and build; final desktop and mobile Chromium flows passed two linked enquiries, independent revocation, cancellation, locale/responsive/200% zoom review and clean active-runtime diagnostics.

P3-02 is enabled only in the local development environment and remains unchecked. The normal development database, media and empty private store were backed up together before the additive migration and database check. Its private directory is outside the workspace and public media with restricted local access. Portable ClamAV 1.5.5 signatures and qpdf 12.4.3 validated the live pipeline with synthetic files. It accepted a one-page PDF and rejected encrypted and zero-page PDFs. Real-scanner desktop and mobile flows passed two-sided uploads, staff sharing, rejection and replacement, reuse across two enquiries, independent withdrawal and cancellation, English/Arabic views and desktop 200% zoom. Portal and document email remain independently configured, with document email disabled. Signed-out document endpoints returned `401` with `no-store`. No deployment, push, live transactional email or production activation occurred.

Default off. Use synthetic files only until retention, deletion, storage quotas, scanner, encryption and restore procedures are approved and tested. Disable document routes, producers and UI together on rollback. Preserve existing files, metadata and audit history. [Back up and migrate before startup](../../docs/development.md#private-document-activation), even while disabled. Reassignment still invalidates stale confirmations and retires notifications. Unlinking and closure still withdraw access.
