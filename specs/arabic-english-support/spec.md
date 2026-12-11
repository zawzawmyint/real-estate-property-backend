# P3-05 — Arabic and English support

Status: Implemented locally — backend verification completed on 2026-12-09. Frontend API parity, lint, formatting, type checking, production build and an earlier 555-unit-test run passed; final regression verification passed 561 unit tests in 79 files, a final type check and production build, and the focused compact-language-controls browser suite 6/6. The active runtime inspections are clean. P3-05 remains unchecked only for the documented human review of Arabic copy and complete keyboard/dialog/calendar interaction coverage; the aborted broad browser run is a limitation, not an acceptance gate.

## Goal

Support the bilingual public website, client portal and staff CRM with backward-compatible manually maintained property translations, Arabic title search and reviewed public editorial content. Next.js owns `next-intl` and UI layout; Express retains persistence, privacy and business rules.

## Scope and exclusions

**In scope**

- Add optional Arabic property title/description fields and derived title-search data while retaining English fields and existing publish requirements.
- Extend existing authorized property write/read, eligible saved-property and property-match projections; support staff searches over both title languages.
- Add optional reviewed Arabic versions of the existing public agency/editorial catalog copy, selected by a bounded locale header with English defaults.
- Verify compatibility for portal authentication, snapshots, notifications, exports/imports and financial workflows consumed by bilingual UI. Use existing native authentication protocols and callback allowlists.

**Out of scope**

- Installing `next-intl` in Express, backend UI-message translation, automatic/AI translation, CMS/editorial administration, new languages, currency conversion or Hijri dates.
- Account-level/cross-device language preference storage, translated email bodies/subjects, new CSV versions/columns, rewriting original notes/snapshots, translating existing chatbot FAQ/answers, or changing financial/lead ownership rules.
- Applying migrations to a normal/production database, deployment, live SMTP activation, commits or pushes as part of this specification task.

## Behavior and contracts

The [backend-owned contract](contract.md) defines the implemented additive fields and affected existing endpoints. The corresponding OpenAPI documents and frontend API snapshots/types were reconciled during backend verification.

- `Property.title` and nullable `description` retain English meaning. Add nullable `titleAr`, `descriptionAr` and non-null derived `searchTitleAr` defaulting to the empty string. No translation table or generic translation service is needed for two fixed fields/languages.
- Admin/Manager may create/update translations through the existing property endpoints. Agents remain read-only; client/public callers gain no writes. Trim non-null title/description to the existing 160/10,000 limits, reject blank non-null strings and unknown fields, and use explicit persistence mappers. PATCH omission preserves, `null` clears. Translation edits respect current archive/lifecycle constraints and remain atomic with search-field/audit updates.
- Existing English publishing requirements remain unchanged; Arabic fields are optional for existing and newly published listings. No language/script detection or automatic content generation. English/Arabic display fallback is a frontend responsibility based on explicit nullable fields.
- Property summaries expose nullable `titleAr` and details additionally expose `descriptionAr` through explicit DTOs. Propagate to existing eligible property-match and saved-property projections using shared selects/DTOs. Unavailable saved properties stay redacted. Historical lead/viewing/deal/audit snapshots keep original text; no extra current-property read bypasses the existing projection to translate a snapshot.
- Staff `q` matches existing normalized English title, Arabic title, city or community without matching owners. Use existing NFC/lowercase normalization. Preserve bounds, AND/OR filter semantics, ordering, counts and pagination. Public location matching remains unchanged; no new public title-search endpoint.
- The additive migration preserves all existing business values and timestamps. Search derivation/backfill and `scripts/check-database.ts` verification include the Arabic title; reruns are idempotent and do not change business `updatedAt`.
- Public agency reads select manually maintained Arabic editorial variants with `Accept-Language: ar`; English/no supported request remains compatible. Preserve identifiers, names, contacts, publication rules, schemas/bounds and fail-closed catalog validation. Add explicit, bounded `resolvedLanguages` metadata for every translatable output field, including whole-array selection and null/empty text, so frontend annotations reflect the actual selected text rather than the request locale. Record `Content-Language` and appropriate `Vary` behavior for localized reads; unsupported headers use English. No staff-account or private data enters the catalog.
- Existing enums, IDs, date strings, money units, error codes/envelopes, inquiry hashes and native authentication routes remain language-neutral. Locale never grants authorization, becomes a money value, or changes an existing idempotency key/hash. In-app notification copy is generated in the frontend from existing type codes.
- Native client auth callback allowlists and email text remain unchanged. The frontend reserves the three existing unprefixed verification/reset/invitation UI entries before normal locale processing or cookie writes, reads the incoming preference and resolves a fixed same-origin English/Arabic destination before token capture; a different browser defaults to English. It disables next-intl's automatic locale cookie updates independently of locale detection and preserves fragment-only confirmation tokens. This is frontend-only routing: no locale/session endpoint, arbitrary redirect target or broader native callback allowlist is added. API tokens, trusted Origin, limiter separation, privacy and account linking rules remain intact.
- Existing property CSV v1 imports/exports retain machine-readable English headers and behavior, including English title/description semantics. Arabic content is edited through the property form in this slice; documentation must state that these formats do not transfer the new translations.
- Audit coverage recognizes `titleAr` and `descriptionAr` changes using the existing property event/field allowlists. Treat Arabic descriptions like existing sensitive descriptions: show safe changed-field information, not raw prose in the general activity log. Language switching creates no business audit event.

## Acceptance criteria

- [x] Fresh/populated migration tests preserve existing business rows/timestamps; Arabic search verification/backfill is bounded and idempotent. The additive `202612080001_property_arabic_content` migration was rehearsed against a disposable copy; its preservation report covered all 29 original tables and every original column/row, and did not alter the normal development database.
- [x] Existing English clients, payloads, property publish requirements and CSV v1 formats remain compatible. CSV v1 remains English-only and does not transfer Arabic fields.
- [x] Arabic write/clear/preserve behavior, limits, lifecycle rules and role denials are covered by HTTP/database tests.
- [x] Public/staff/detail, property matching and eligible saves expose only permitted translation fields; unavailable saves and original snapshots remain protected.
- [x] English and Arabic staff title queries return correct filtered totals, ordering and pages without owner-data matching.
- [x] Public editorial locale selection/fallback preserves contacts, identifiers, bounds and unpublished/private-data exclusion.
- [x] Partial Arabic editorial variants expose accurate per-field/whole-array `resolvedLanguages`; English defaults, null/empty values and metadata redaction/allowlists are contract-tested.
- [x] Translation edits emit correct redacted atomic property audits, including rollback behavior.
- [x] Bilingual authentication/recovery/invitation and financial integration tests preserve existing protocol, role, token, replay and ownership safeguards.
- [x] Backend OpenAPI, frontend snapshots/types, both repository checks/builds and scoped cross-repository browser acceptance pass before P3-05 is marked delivered.

## Validation

Implemented coverage lives in `tests/arabic-english-support.test.ts` and `tests/arabic-english-support-contract.test.ts`, with populated-migration coverage in the existing `tests/migration.test.ts` and affected property, portal and matching regression suites. They cover role boundaries, missing/partial/null translations, Unicode/mixed-script titles, old English payloads, audit privacy, failed transaction rollback, optional public catalog variants, unsupported locale headers and search pagination. Backend `bun run check` passed (438 tests in 102 files), and the preview-copy migration rehearsal passed `db:check`; a fresh read-only schema-and-all-data hash of the original database matched `original-before.db`. The original has no Arabic columns; the preview copy has them. Frontend API snapshots/types and `api:check` also passed. Frontend API parity, lint, formatting, type checking, production build and an earlier 555-unit-test run passed; final regression verification passed 561 unit tests in 79 files and a final type check and production build. Scoped browser evidence covers critical desktop/mobile flows, import regressions, reviewed Arabic responsive/native-zoom captures and a final 6/6 `compact-language-controls.spec.ts` run covering public English/Arabic headers at 1440/768/390/320, 320px portal navigation, staff sign-in/account-menu control placement and live-viewing property reselection annotations. The compact suite was rerun after removal of the obsolete 88px/76px header-height override. CUA verified updated English home and Arabic-to-English switching; Next DevTools identified the expected checkout and active homepage session, with empty configuration and session errors. The earlier Chrome/Next DevTools inspection also verified the active Arabic Contact session: Chrome focused an empty Full name field without typing, then switched to `/ar/contact` without a discard prompt. The broader 580-case run was aborted for auth-quota, concurrent-fixture and dev-runtime issues and is not represented as a clean run.

Explicit editorial fixtures include an Arabic agent title with an English fallback biography, missing/empty Arabic arrays, a null address and an English-only response. Assert both the displayed values and exact language metadata; the frontend browser matrix additionally checks real legacy email fragments/cookies and guards on actual forms.

## Risks and rollout

The [implementation plan](../../docs/superpowers/plans/2026-12-08-arabic-english-support.md) coordinates the two independent repositories on `feat/arabic-english-support`. The schema/DTO work precedes the Arabic editors, and old fields/URLs remain intact. Before any later authorized normal-database activation, back up and rehearse; this delivery did not activate the migration against the normal development or production database. Application rollback must retain entered translations. Public catalog requests must not share cached English/Arabic variants incorrectly. Arabic copy and complete keyboard/dialog/calendar interaction coverage across every surface still require human review; no production, SMTP or normal-database activation is claimed.
