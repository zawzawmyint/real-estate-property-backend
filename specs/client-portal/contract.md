# P3-01 — Client portal contract

Status: Implemented and locally verified on 2026-11-30. This backend-owned narrative is authoritative; the OpenAPI source is [client-portal.openapi.yaml](../../docs/api/client-portal.openapi.yaml).

## Common rules

Client routes require a live verified client session; staff routes require existing staff authentication and current lead access. Identity always comes from the session, never a body/query client ID. All responses use `Cache-Control: no-store`. Mutations require the configured application Origin, strict bounded input and existing JSON middleware where a body is used. GETs never mutate links.

Business errors use the existing `{ error: { code, message, requestId } }` envelope. Use 401 for no valid session, 403 for unverified client/wrong identity realm, 404 for missing/inaccessible resources, 409 for state conflicts, 422 for invalid input and 429 with Retry-After for limits. Invitation acceptance returns generic `INVITATION_INVALID` for wrong email, expiry, revocation, staleness or another client's claim; do not reveal the recipient or lead. No arbitrary return URLs.

## Native client authentication

Mount a distinct native Better Auth handler under `/api/v1/client-auth`. Allow only registration, email/password signin, signout, get-session, send-verification-email, verify-email, request-password-reset and reset-password with their native methods/protocol. Exact route names and payloads must be verified against installed 1.7.12 before adding the OpenAPI document; do not wrap native authentication in custom credentials controllers. No staff role input, social login, email changes, account linking or client-supplied verification flags.

Registration input is name/email/password; credential input email/password; email requests use email and a fixed allowlisted application callback. Use native token validation and password hashing. Verification GET may verify email, but never accept a CRM invitation or establish a client session automatically. Send generic recovery/resend/signup acknowledgements. A failed or missing mail delivery must never grant portal access. Auth native errors retain their vendor envelope; UI maps safe allowlisted codes.

## Client saved properties

- `GET /api/v1/client/saved-properties/state` -> 200 `{ propertyIds: string[] }`, ascending property ID, at most 200 IDs belonging to the authenticated verified client. Includes unavailable saved relations, excludes hard-deleted rows and all property details. No query parameters or caller-supplied client identity. This bounded projection supports optional Save controls without reading full collection pages.

- `GET /api/v1/client/saved-properties?page=1&pageSize=20` -> 200 `{ items, page, pageSize, total }`; sort savedAt descending then propertyId ascending. page >= 1, pageSize 1–50; unknown query keys rejected.
- Available item: `{ propertyId, savedAt, available: true, property }`, where property uses the existing public listing summary DTO, never the staff property DTO. public URL is constructed from its ID.
- Unavailable item: `{ propertyId, savedAt, available: false, property: null }`; no title, location, image, owner or private state. A hard-deleted property's saved relation disappears.
- `PUT /api/v1/client/saved-properties/:propertyId` with no body -> 200 `{ propertyId, saved: true }`; published/available property required for a new save. Already saved is idempotent success even at the 200-item bound; unavailable rows are removable but cannot be newly saved. Serialize count/insertion so concurrent saves cannot exceed the bound. Return 409 `SAVED_PROPERTY_LIMIT` at 200 for a new save.
- `DELETE /api/v1/client/saved-properties/:propertyId` with no body -> 204 even when already absent. Never delete another client's relation.

## Client viewing appointments

- `GET /api/v1/client/viewings?scope=upcoming&page=1&pageSize=20` -> 200 `{ items, page, pageSize, total }`. scope is upcoming (default) or history. Upcoming = status scheduled and startsAt >= now, ascending startsAt/id; history = startsAt < now or status completed/cancelled, descending startsAt/id. The sets are disjoint.
- Item: `{ id, property: { title, location, publicUrl }, startsAt, endsAt, status }`. title/location are the appointment's existing title/location snapshots (location nullable). publicUrl is nullable and points only to a currently published/available listing. Status is scheduled/completed/cancelled; times are ISO 8601 UTC strings. Return only appointments whose lead currently links to this client.
- No lead IDs, names/contact details, feedback, owner information, agent-private fields, tasks or versions. No client detail or write endpoint for appointments. Staff APIs do not accept client sessions.

## Staff lead invitation and link controls

- `GET /api/v1/staff/leads/:leadId/client-portal` -> 200 `{ linked: boolean, pendingInvitation: null | { id, expiresAt, valid: boolean } }`. Only staff with current lead access may read it. No raw token, client password, unrelated account lookup or invitation-recipient search.
- `POST /api/v1/staff/leads/:leadId/client-invitations` with `{ expectedVersion: integer >= 1 }` -> 201 `{ invitationId, expiresAt, delivery: "submitted" }`. Recipient is the current normalized lead email. Check current staff/resource permission and lead version; reject missing email with 422 `LEAD_EMAIL_REQUIRED`, stale version with 409 `LEAD_CHANGED`, or already linked lead with 409 `CLIENT_ALREADY_LINKED`.
- Send one portal invitation email containing only brand, invitation link and expiry, with escaped HTML/plain text. Submitted means SMTP accepted, not inbox delivery. Stage an unusable candidate before SMTP; activate and supersede the prior pending invite only after accepted submission and a second current-context transaction check. Failure/stale context leaves the candidate invalid, even if its mail arrives. Return a safe retryable message without exposing token material; a fresh send can create a new token. Do not retry automatically after uncertain delivery.
- `DELETE /api/v1/staff/leads/:leadId/client-invitations/:invitationId` -> 204 for an already revoked/absent invite within an accessible lead; revoke only a matching lead invitation. Recheck current Agent ownership or Manager/Admin access.
- `DELETE /api/v1/staff/leads/:leadId/client-link` -> 204; Manager/Admin only, with explicit UI confirmation. Delete the link and revoke pending invitations atomically. Already unlinked is idempotent. Agents cannot unlink.

## Invitation acceptance

- Email points to `/portal/invitations/accept#token=<opaque-token>` on the application origin. Use a fragment to avoid server access-log query tokens; no third-party assets. Read token into memory and remove the fragment. If login/verification is required, ask the client to reopen the email link after completion rather than storing a token in localStorage or arbitrary redirects.
- `POST /api/v1/client/invitations/accept` with `{ token: string }` -> 200 `{ linked: true }`. Bound token length to 512 characters and validate the generated encoding. Request requires verified client session and explicit confirmation. Acceptance matches normalized account email to recipient, checks current issuer/resource/lead context, and consumes the invite with the one-client-per-lead link in one transaction.
- Repeat from the original client is a safe 200 only if its original link still exists. Unlink/relink never resurrects an old invite. Concurrent claims serialize under the unique lead-link constraint. No account/lead metadata is returned on failure.

## Contract artifacts

[`docs/api/client-portal.openapi.yaml`](../../docs/api/client-portal.openapi.yaml) is referenced from the root OpenAPI document. The independent frontend repository keeps a local OpenAPI snapshot, generated declarations and a narrative mirror. API parity is part of the verified frontend gate; do not hand-edit generated declarations.
