# P3-01 — Client portal

Status: Verified locally — 2026-11-30. Its additive migration is applied to the original local database; production activation, live SMTP/inbox verification and deployment remain separate.

## Goal

Let verified clients save public properties and read appointments belonging to CRM leads explicitly linked by staff invitation.

## Scope and exclusions

- In scope: free name/email/password registration, email verification, login/logout, password recovery, persistent saved properties, staff invitations and read-only viewing appointments.
- Agents invite only from their currently assigned leads; Managers/Admins invite from any lead. Backend authorization is authoritative.
- Exclude client booking, rescheduling, cancellation, messaging, documents, commissions, localization, client CRM lead screens, contact/profile editing, automatic contact matching and automatic inquiry-to-account linking. Public inquiries retain their existing behavior.
- Registration/saving does not create a lead. Clients can use saved properties without any linked lead or viewing.

## Behavior and contracts

The implemented backend-owned [contract](contract.md) defines HTTP shapes and access. Preserve the existing staff API and public inquiry contracts.

### Agreed behavior

- Clients freely register with name, email and password; email verification is required before portal use. Login is conventional email/password, with logout and password reset.
- An authenticated, verified client saves/unsaves properties and sees only their own saved collection.
- Public Save controls use a bounded, client-authenticated saved-ID projection (`GET /api/v1/client/saved-properties/state`, returning `{ propertyIds: string[] }`, at most 200) so rendering does not fetch full saved-property pages. Optional controls load independently from the main public/CRM content.
- Staff send invitations from CRM lead detail. An invitation grants no access until explicitly accepted by the verified account matching its recipient email.
- One client can link multiple leads; each lead has at most one linked client. A link exposes all existing and future appointments for that lead, including completed/cancelled appointments, through a restricted client DTO.
- Appointments show property title/location, start/end time and scheduled/completed/cancelled status. Public property links appear only while publicly accessible. No internal feedback, lead/contact fields, owner information, tasks, staff notes or CRM links are returned.
- Changing a viewing in CRM is reflected on the next portal read/refresh. No realtime channel or client viewing mutation is required.

### Implemented defaults

- Use a separate Better Auth instance at `/api/v1/client-auth`, with dedicated ClientUser/ClientSession/ClientAccount/ClientVerification models, separate secret and cookies, and no staff-role plugin. Keep the staff instance and closed staff signup unchanged. The same email may independently exist in both identity stores; sessions cannot cross-authorize.
- Normalize email by trim/lowercase, without provider-specific alias rewriting. Name: 1–120 trimmed characters; email: maximum 254 characters; password: 12–128 characters without trimming. Disable email changes in this slice. Use an eight-hour session, no cookie session cache, and revoke all client sessions on password reset.
- Verification links expire after one hour; password-reset links after 30 minutes; invitations after seven days. Verification transitions must not be replayable to create a new session. Reset and invitation acceptance are single-use. Verification does not automatically sign in: clients return to login.
- Add `CLIENT_PORTAL_ENABLED`, default false, and `CLIENT_AUTH_SECRET`. When enabled, fail startup on missing/invalid secret, trusted application origin or existing SMTP configuration. Existing business-email group flags do not control portal account mail. No new dependency is assumed.
- Reuse the existing SMTP sender/configuration for verification, reset and invitation emails through a small portal-owned mail adapter. Do not extend the business notification queue/ledger in this first slice. Bound sends and handle rejected promises; provider acceptance is not proof of inbox delivery. A failed send leaves no active invitation; signup remains unverified and offers resend; reset offers a new request. Never automatically retry uncertain sends. All sends count against the same provider allowance; impose a shared portal-mail send budget below that allowance before enabling production alongside existing workers.
- Rate-limit signup/login by ingress-validated IP (10 attempts/15 minutes) and normalized email (5 attempts/15 minutes). Verification/reset mail requests and invitations: 1/minute and 5/hour per recipient; invitations additionally 10/hour per staff actor. A single-instance limiter is acceptable locally; enforce equivalent shared ingress limits before multi-instance release. Generic signup/recovery/resend acknowledgements do not reveal account existence. Limit JSON bodies to 16 KiB; reject unknown business-request keys.
- Save only currently published/available public listings. Use a unique `(clientId, propertyId)` relation, idempotent PUT/DELETE, a maximum of 200 saves and deterministic pagination. Unpublished/archived/deleted/unavailable properties appear as a generic unavailable saved item with only its saved property ID/date and removal control; never expose stale private listing data. Hard deletion removes the relation. Recheck visibility when reading.
- Persist invitation token digests, recipient email, lead ID, issuer ID, lead version at issue, expiry and lifecycle timestamps. Generate at least 32 random bytes. Never log tokens, passwords or token-bearing URLs. Build links only from the configured application origin.
- One pending invite per lead: a new successful send supersedes the old invite. Bind to the lead's current nonempty email; no recipient override in the invitation form. Staff can correct the lead email through the existing workflow first. Revalidate current active issuer, role/resource permission, lead version and email at acceptance. A lead edit/reassignment invalidates a pending invite conservatively; show a resend instruction. An accepted link survives later reassignment and lead contact edits: CRM contact edits never transfer account ownership.
- Accept transactionally: valid invite plus verified matching client plus currently unlinked lead; atomically consume the invite and create the link. Concurrent different-account claims cannot succeed. Repeating an already accepted invite from the same client returns the existing success while the link still exists; otherwise return a generic invalid-invitation result.
- Authorized staff can revoke pending invites; Managers/Admins can unlink an incorrect accepted client through CRM lead detail. Unlink requires confirmation, invalidates all pending invites and immediately removes appointment access. Relinking requires a fresh invitation. This small recovery control does not edit appointments.
- Appointment access queries join current client/lead links on every request. Default view lists upcoming scheduled appointments; a separate history tab includes started/past scheduled appointments and completed/cancelled ones. Use UTC storage and explicit Asia/Dubai display. Lists use page/pageSize (20 default, 50 maximum), stable ordering and totals; no private caching.

### Persistence and boundaries

- Proposed feature tables: ClientSavedProperty (unique client/property), ClientLeadLink (unique lead; indexed client), ClientLeadInvitation (unique token digest; lead/status/expiry indexes), plus native client-auth tables. Use existing property/lead/viewing relations, not copied appointment records.
- Invitation status transitions: pending -> accepted/revoked/superseded; expiry and current-context invalidity are checked at use. Mail failure never yields an acceptable token. Commit acceptance/link changes atomically; do not hold a database transaction open across SMTP.
- Existing lead/viewing deletion restrictions remain. Property hard deletion cascades saved relations only. Preserve staff credentials, sessions, assignment semantics and existing audit-log coverage. Invitation/link metadata is not silently added to P3-04 event taxonomy; extending that investigation UI is separate scope.
- Protect every client business route with a live verified client session and every staff route with live staff and resource checks; require trusted Origin for writes. Keep native auth protocol and its narrowly allowlisted endpoints. Cookies are HttpOnly, SameSite=Lax, Secure in production, path `/`, distinct from `agency.session` and `__Host-agency.session`.
- Email-link GET navigation must not accept an invitation. Acceptance is an authenticated POST after confirmation. Invitation pages use no-referrer/no-store and no third-party assets; clear token-bearing browser URLs after capture. Never redirect to arbitrary callback URLs.

## Acceptance criteria

- [x] Free signup verifies email; unverified users cannot read/write portal data or accept invites; reset revokes existing sessions.
- [x] Client/staff cookies, secrets and identities remain isolated, including the same email used for both accounts; staff signup remains closed.
- [x] Save/unsave persists across sessions; duplicate requests, pagination, the 200-item bound and unavailable/deleted properties behave as specified.
- [x] No signup/save/inquiry implicitly links a CRM lead; matching email/phone grants no access.
- [x] Agents cannot invite/revoke from unassigned or other agents' leads; Managers/Admins can operate agency-wide; missing lead email is explained.
- [x] Only verified invited-email accounts accept; expired/revoked/superseded/stale/failed-send invites fail without leaking lead data. Concurrent acceptance and safe replay are covered.
- [x] One lead links to one client, one client links multiple leads; accepted links survive reassignment; Manager/Admin unlink removes access on the next request.
- [x] Appointments reflect CRM changes, paginate upcoming/history correctly and expose only the explicit DTO, even when the underlying property becomes private.
- [x] Client sessions cannot mutate appointments or access CRM staff APIs; no cross-client access through supplied IDs, tokens or caches.
- [x] Account/invitation mail works with captured SMTP, safe failure recovery, expiry and rate limits; no secrets/tokens appear in logs or unrelated emails.
- [x] Fresh/populated migrations, quality gates, integration/browser acceptance and documentation reconciliation pass before P3-01 is checked off.

## Validation

Backend `bun run check` passed lint, formatting, TypeScript, build and 417 tests in 96 files. Fresh/populated disposable migration coverage and `bun run db:check` passed. Captured SMTP/SQLite integration and focused browser evidence covered registration/verification/login/reset, cross-realm isolation, saves, invitation lifecycle/replay, viewing redaction and unlink. The frontend gate passed API parity, lint, formatting, generated types/type checks, 487 tests in 67 files and production build; its focused browser run passed all eight portal cases. A previous 102-case browser attempt was not clean; its six failures have passing focused replays.

## Risks and rollout

Additive migration; no historical matching/backfill. Portal defaults off. Before enabling, back up/migrate the target database, configure compatible client-auth and SMTP, validate shared mail budgets and ingress limits, and verify controlled-recipient mail delivery. Existing Phase 1/2 live-release prerequisites remain. Disable the portal to stop client access and invite actions while retaining records; keep a schema-compatible binary and never drop client data during rollback. Normal-database migration, production mail and deployment are not authorized by these documents.

The implementation verified installed Better Auth 1.7.12 source/types for separate model mapping, token semantics and native endpoint options; Context7's nearest indexed documentation was 1.7.15. No package upgrade was made.

## Implementation evidence

Implementation and verification are recorded above and in the delivery plan. No live SMTP/provider inbox test, deployment, commit or push was performed.
