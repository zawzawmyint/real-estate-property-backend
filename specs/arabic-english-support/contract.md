# P3-05 — Bilingual-content contract

Status: Implemented and backend-verified locally — 2026-12-09. This backend-owned contract describes the implemented API; the machine-readable OpenAPI documents remain the authoritative API schema. Frontend keeps a repository-local prose snapshot at `docs/contracts/arabic-english-support.md`.

## Property fields

- Keep `title: string` and `description: string | null` as English; do not rename them or convert them to locale-dependent values.
- `titleAr?: string | null` and `descriptionAr?: string | null` are accepted by `POST /api/v1/staff/properties` and `PATCH /api/v1/staff/properties/:id`. Non-null strings trim to 1–160 and 1–10,000 characters respectively; blank/oversized/wrong-type input fails with existing 400 validation behavior. Omitted create fields store null; omitted PATCH fields preserve; null explicitly clears.
- Existing Admin/Manager write and Agent read permissions, trusted Origin/body bounds, archive restrictions and English publish requirements remain authoritative. Use explicit writes/selects and escape rendered text; no HTML or automatic translation.
- Public/staff property summaries add `titleAr: string | null`; details additionally add `descriptionAr: string | null`. The fields are present, including null, in new responses. English defaults and all existing fields retain their meanings.
- Extend eligible property-match and saved-property DTOs only where an existing property projection is already authorized. Unavailable saved rows retain `property:null`. Client appointment snapshots and staff historical lead/viewing/deal/audit snapshots stay original-language; locale does not authorize reading current private listing content.

## Persistence, search and audit

`Property.titleAr`, `descriptionAr` and derived `searchTitleAr` are present; the latter is the existing NFC/lowercase normalization of titleAr, or an empty string. The additive `202612080001_property_arabic_content` migration defaults the fields to null/null/empty without modifying original English or business timestamps. All create/update paths and the existing bounded search backfill/verification include the Arabic title.

Existing `GET /api/v1/staff/properties?q=...` adds Arabic title matching to the current title/city/community OR group; other supplied filters still combine as before. Preserve length/page bounds, ordering and eligible record scope. Do not add fuzzy transliteration, description search or owner-field matching. Public property location search retains its existing contract.

Existing property audit events include new changed-field names atomically; Arabic descriptions follow existing description redaction. Stored snapshots are not backfilled or rewritten when translations change.

## Public editorial content

`GET /api/v1/public/agency`, `/api/v1/public/agents` and `/api/v1/public/agents/:slug` accept optional `Accept-Language`. Supported primary languages `en`/`ar`, including regional tags such as `ar-AE`, select the highest-quality supported range, with header order breaking ties. Ignore zero-quality ranges during selection; if none is selected, use the English compatibility default rather than returning 406. Malformed headers, headers longer than 512 characters or more than 16 ranges also default to English. Frontend sends its validated `en` or `ar` explicitly.

Existing catalog fields remain English required values. An internal optional `translations.ar` variant contains only the translatable editorial fields: agency address and office-hours labels/text; agent title, specialties, introduction and biography. Variant fields are optional/nullable; non-null scalars use their existing trim/non-empty/length constraints, and non-null arrays use existing entry/row bounds. Blank scalar strings are invalid, not a fallback signal. Missing/null scalars and missing/null/empty arrays fall back individually to the English field. Non-empty Arabic arrays are validated and selected as whole values; malformed present variants fail existing catalog validation rather than publishing unsafe partial data. Spoken-language catalog values stay stable; the frontend translates their known display labels without breaking language/flag lookup. Names, slugs, contacts, map/portrait URLs, time zone, demo identity and publication/privacy rules remain unchanged.

DTOs retain existing content keys and add `resolvedLanguages`, an explicit allowlisted object describing the actual source language of each translatable output field. Explicit Arabic requests receive selected/fallback editorial strings plus their resolved languages. Return `Content-Language: en|ar` for the negotiated representation, merge `Vary: Accept-Language` with existing headers, preserve existing cache restrictions and include locale in any new cache identity. The response-wide language is not a substitute for per-field metadata. Do not add a staff-account connection or new catalog-edit endpoint.

### Resolved editorial language metadata

- Language values are only `en`, `ar` or `null`; metadata contains no raw text, internal catalog variants, private fields or IDs.
- `PublicAgency.resolvedLanguages` has exactly `address` and `officeHours`. Address is null-language when the selected value is null. Office hours is null-language when the selected array is empty; otherwise it identifies the source language for all selected row labels/text.
- `PublicAgentSummary.resolvedLanguages` has exactly `title` and `specialties`. Title always has `en` or `ar`; specialties has null-language for an empty selected array, otherwise the selected whole-array language.
- `PublicAgentDetail.resolvedLanguages` contains the summary keys plus `introduction` and `biography`, each `en` or `ar` because their existing fields are non-empty. Extend the summary metadata explicitly rather than replacing it with unrelated keys.
- A missing/null Arabic scalar or missing/null/empty Arabic array uses the English field and reports `en` when that selected English field contains text. Non-empty Arabic arrays replace a field as a whole; there is no per-paragraph/per-row mixed fallback within one array in this slice. Null/empty final values report `null` irrespective of requested locale.
- Example: requested `ar`, Arabic title supplied and Arabic biography absent produces `resolvedLanguages.title=ar` and `resolvedLanguages.biography=en`. Frontend annotates the title as Arabic and biography as English. It must not guess from script, request locale or `Content-Language`. Property DTOs retain their separate raw-English/raw-Arabic-field contract and do not gain this metadata object.
- Include metadata on English/default responses as well. Update corresponding public-agency OpenAPI schemas and generated types; old English content values stay unchanged and existing consumers can ignore the additive object. Test exact keys/nullability and partially translated fixtures.

## Locale-neutral compatibility boundaries

- All `/api/v1` and `/media` paths stay unprefixed. Locale-prefixed UI routes grant no API access. English consumers without a locale header remain compatible.
- API enums, errors, IDs, numeric/date formats, private DTO rules and business hashes are unchanged. Known UI error codes map to frontend translations; safe generic localized fallback handles unknown messages.
- Native Better Auth, client-auth callback allowlists, auth cookie names, token placement and mail body language remain unchanged. The frontend reserves the three existing unprefixed verification/reset/invitation UI entries before ordinary locale processing or any language-preference write, reads the incoming `NEXT_LOCALE` value and selects only the fixed same-origin English/Arabic UI destinations. No next-intl automatic cookie writer may replace that incoming preference. Redirects leave fragments unspecified so the browser carries them; only the final confirmation UI captures/clears the token. Preserve trusted same-origin rules and explicit confirmation, with real browser `Set-Cookie`/fragment tests; no backend locale endpoint or expanded callback allowlist is introduced.
- CSV import/export headers, versions, digests and English field semantics are unchanged. New Arabic content is not part of CSV v1 transfer. No historical financial/title snapshot migration is introduced.

## OpenAPI delivery

The bundled `docs/api/openapi.yaml` property schemas, `client-portal.openapi.yaml` and the inline property-match schema in `leads.openapi.yaml` include the property fields; `public-agency.openapi.yaml` documents editorial negotiation and responses. Audit changed-field enums and the inline chatbot eligible-property projection were reconciled where affected, as were the frontend snapshots/generated types. No unrelated endpoints were added.
