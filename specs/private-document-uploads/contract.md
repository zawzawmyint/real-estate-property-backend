# P3-02 private documents API contract

Status: Implemented locally, 2026-12-14; production activation pending. Backend owns this contract. The matching OpenAPI and frontend snapshot are generated/checked from this delivered interface.

## Common rules

Prefix /api/v1. Require a live session in the route's realm, verified client for client endpoints, current resource authorization, configured Origin for writes and strict allowlists. Apply per-actor request and byte limits. No client identity in input. Use opaque UUIDs, UTC ISO timestamps and Dubai YYYY-MM-DD due dates. Lists use page and pageSize (defaults 1 and 20, maximum 50), newest first with ID tie-break, returning {items,page,pageSize,total}.

Writes require Idempotency-Key (UUID) scoped to actor, operation and target. Compare normalized fields and file digests. Same payload replays the authorized outcome without duplicate side effects, different payload conflicts. Reauthorize before replay. Use expectedRevision for mutable targets and compare atomically. Return the updated resource with 200, creation with 201, withdrawal or reminder with 204. No automatic resubmission on timeout.

## Resource shapes

- Personal types are emirates_id, passport, residence_visa, salary_certificate and bank_statement. Transaction types are contract, receipt and other. Require a 1–80 character label for other. Keep signed returns separate from the agency original.
- Version = {documentId,versionId,type,label,createdAt,files:[{fileId,displayName,mediaType,bytes}]}. Use safe generated display names. Never expose storage keys or stable cross-lead library IDs to staff. For a submitted personal file replace documentId and versionId in staff output with a request-scoped submissionId and scope file handles to that submission.
- Request = {id,type,label,status,revision,dueDate,message,rejectionReason,overdue,submission,allowedActions}. Nullable dueDate, message, reason and submission. Status is awaiting_upload, pending_review, verified, rejected or cancelled. Messages up to 500 trimmed characters. Return reason only for rejection. Client rows add {enquiryLabel,agentDisplayName} using safe property context or a non-sensitive enquiry reference. No CRM lead IDs, contact data, staff notes or deal amounts in client responses.
- Library item = {currentVersion,revision,grants:[{grantId,versionId,enquiryLabel,agentDisplayName,sharedAt,revision}]}. Include active grants to older versions. Shared item = {shareId,version,enquiryLabel,sharedAt,revision}. Staff transaction item = {version,revision,dealId,activeShareId,activeShareRevision,allowedActions} with nullable deal/share IDs. The staff transaction-record page adds nullable `eligibleDealId`, an attachment capability for the current agent rather than commission data. Staff list rows include uploader role and review time where relevant.
- Multipart uploads include a strict JSON metadata part plus 1–5 files, each 1 byte to 10 MiB, at most 25 MiB combined. Allow PDF, JPEG and PNG. Bound metadata and multipart overhead separately. Check declared type, extension, decoded content and scan result. One failed part rejects the whole set.

## Staff routes

Base /staff/leads/{leadId}/documents. Require current lead rights and the additional deal checks in the backend spec. Gate requests and client sharing on a live accepted link. Use existing portal invitation flow if absent.

- GET /requests and GET /records return paged requests and transaction items respectively. Requests include aggregate {verified,required} over all pages excluding cancellations. Return an opaque linkRevision for the current link or null. Compare it on client-directed writes to prevent sending to a replacement client.
- POST /requests accepts {linkRevision,items:[{type,label?}],dueDate?,message?} with 1–10 distinct type/label pairs. Reject past dates and duplicate unfinished requests. Create all or none and return {items}. Send one notification for the batch.
- POST /requests/{id}/submission accepts multipart {expectedRevision,linkRevision} for an on-behalf submission. POST /requests/{id}/review accepts {expectedRevision,decision,reason?} where decision is verify or reject. Require 1–500 trimmed characters only for reject. Review only the current pending submission.
- POST /requests/{id}/cancel and POST /requests/{id}/remind accept {expectedRevision,linkRevision}. Remind only while awaiting upload or rejected, at most once per request per 24 hours. Return the updated request on cancellation.
- POST /records accepts multipart {type,label?,dealId?} for a staff-only transaction file. POST /records/{documentId}/versions accepts multipart {expectedRevision}. New versions stay private until shared. POST /records/{documentId}/shares accepts {versionId,expectedRevision,linkRevision} and returns a share. Allow one active share per record and link. Withdraw the active share before replacing a record or sharing a replacement. DELETE /shares/{shareId} uses If-Match with the share revision.
- GET /requests/{id}/files/{fileId} and GET /records/{documentId}/files/{fileId} require exact current submission or authorized record membership. Deny access through alternate IDs.

## Client routes

Base /client/documents. Derive ownership from the verified session. Require current link generation for request and shared resources.

- GET /library, GET /requests and GET /shared return paged library, request and shared rows. POST /library accepts multipart {type} for personal types only. POST /library/{documentId}/versions accepts multipart {expectedRevision}. Both return a library item.
- POST /requests/{id}/submit accepts JSON {expectedRevision,versionId} for an explicitly selected owned matching personal version, or multipart {expectedRevision} for new files. New personal files become a library item with a specific grant in the same operation. Transaction submissions stay on that lead. Return the pending request. Reject stale, mismatched, foreign or cancelled submissions. Do not silently grant access to later versions.
- DELETE /grants/{grantId} uses If-Match with grant revision. Revoke only the caller's selected grant. Reconcile the associated request atomically.
- GET /library/{documentId}/files/{fileId}, GET /requests/{id}/files/{fileId} and GET /shared/{shareId}/files/{fileId} check ownership, current client submission or exact pinned outbound share respectively. Staff-submitted files are hidden from clients unless explicitly shared through records.

## Responses and delivery

All responses use private, no-store. File GET requires mode=preview or download. Return safe raster previews only, with download fallback when preview is unavailable. Serve validated originals as attachments with explicit media type, safe filename and nosniff. Never return a public URL. Recheck authorization on every request including repeated downloads.

Use {error:{code,message,requestId}}. Map 400 malformed input, 401 unauthenticated, 403 wrong realm or role, 404 missing or inaccessible, 409 revision, state or replay conflict, 413 size limit, 415 unsupported type, 422 validation or rejected file, 429 quota or cooldown with Retry-After and 503 private storage or scanner unavailable. No file or account details in errors.
