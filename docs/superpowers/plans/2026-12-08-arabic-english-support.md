# 🌐 P3-05 Arabic and English Support Plan

> **Goal:** Deliver complete English/Arabic public, client-portal and staff-CRM interfaces with safe locale navigation, RTL layouts and manually maintained property translations.

---

## 🎯 Objective

Make the existing application usable in both languages while preserving English links, private-resource boundaries, recorded business history and exact financial/date behavior. Implementation is complete locally. P3-05 remains unchecked only while required Arabic copy and complete keyboard/dialog/calendar interaction coverage receive human review; the aborted broad browser run is documented as a limitation, not a gate.

---

## 📦 Scope

**In scope**

- `next-intl` across the public website, client portal and every staff CRM module, including shared UI, accessibility copy, validation and recovery.
- Arabic RTL/font work, locale-aware metadata, remembered browser choice and safe language switching.
- Manual Arabic property title/description editing, field-level English fallback, Arabic title search and reviewed Arabic public editorial catalog copy.
- Backward-compatible APIs/migration, contract generation, role-aware integration tests and documentation reconciliation.

**Out of scope**

- AI/automatic translation, translation SaaS/CMS, other languages, cross-device/account language preferences, changing money/time-zone rules or rewriting historical notes/snapshots.
- Email subject/body translation, CSV-format changes and chatbot answer/FAQ translation. Their surrounding web UI remains bilingual; compatibility email links open safe localized confirmation screens.
- Deployment, commits, pushes, normal-database activation and live SMTP verification.

---

## ⚙️ Assumptions & Constraints

**Technical**

- Two independent repositories on `feat/arabic-english-support`. Existing baseline: Next.js 16.4.6/React 19.3.1 frontend and Express/Prisma/SQLite backend. Keep Webpack, native Better Auth and existing feature boundaries.
- `next-intl` 4.16.4 is installed in the frontend. No backend i18n package, global locale state, duplicated screens or generic translation infrastructure is added.
- Existing English URLs stay unprefixed; Arabic uses `/ar`. `/en/...` canonicalizes to English. API/media/assets remain unprefixed. Locale never supplies authentication, resource access, enum values or idempotency identity.
- Gregorian dates, `Asia/Dubai`, AED fils and integer/BigInt calculations remain unchanged. Display Latin digits in both locales; normalize supported Arabic numeric entry before existing strict parsers.

**Product / Business**

- User approved both languages for all three areas, `next-intl` and manually entered property translations.
- Proposed compatibility default: English title/description remain canonical and retain current publish requirements; Arabic fields are optional with explicit field-level English fallback. There is no translation-completeness publishing gate in this slice.
- Remember language per browser using a validated cookie; root entry honors it while explicit deep links retain their language. Dirty forms require a stay/discard choice; pending/uncertain writes and captured secret confirmation steps block switching.
- Human review of Arabic copy is an acceptance gate. An author-provided name, note, address, snapshot or assistant answer is original-language content, not an untranslated UI-message defect.

**Dependencies**

- Read the [backend specification](../../../specs/arabic-english-support/spec.md) and [backend-owned contract](../../../specs/arabic-english-support/contract.md) before execution. The backend owns the full contract and its own corresponding specification.
- Existing property lifecycle/search/audits, portal identity isolation, invitation confirmation and financial reconciliation must remain verified. Select a licensed local Arabic font and retain its license before visual acceptance.

---

## 🧩 Proposed Approach

- Use shared `messages/en/{common,public,portal,crm}.json` and `messages/ar/{common,public,portal,crm}.json` catalogs with key/ICU parity checks. `src/i18n/routing.ts` and `request.ts` provide routing and request messages; feature presentation keeps exact display/input needs local.
- English paths remain stable with `localePrefix: as-needed`, `localeDetection: false` and `localeCookie: false`. `src/i18n/locale-preference.ts` owns validated preference writes; no library writer can replace an incoming cookie. The three legacy email entries resolve before ordinary locale routing/cookie changes. Root entry uses the remembered preference; committed explicit UI navigation synchronizes it while speculative prefetches do not. Canonical `/en` aliases record English only on an actual document navigation. Locale routes sit under `src/app/[locale]/`; API/assets remain outside.
- The shared language switcher uses `src/i18n/locale-navigation-guard.tsx`, `useLocaleNavigationGuard({dirty, pending, uncertain, sensitiveToken})` and `requestLocaleChange(targetLocale): Promise<boolean>`. It aggregates stable mounted-owner booleans, stores no form values/secrets and rechecks after a single discard confirmation before writing a preference or navigating.
- Extend existing `Property` with `titleAr`, `descriptionAr` and derived `searchTitleAr`; keep English field names. Backend existing property modules own writes/search/DTOs; existing agency modules own optional Arabic editorial variants and bounded header selection.
- Backend API changes are additive property translation fields, optional editorial locale negotiation and explicit `resolvedLanguages` metadata on public agency/agent DTOs. Preserve content keys; describe the actual source language of each selected scalar/whole array, with null metadata for null/empty final values. Frontend uses metadata for language/direction annotations instead of guessing from `Content-Language`. Raw bilingual property fields still use their shared property-content selector; historical snapshots and unavailable-save redaction remain unchanged.
- Reuse existing feature forms, shared UI, action forwarding, error codes and primitive components. Convert process-wide/date-message constants into explicit locale-aware presentation without changing persistence schemas for transactions or native auth.
- Keep this one coordinated plan in both repositories. Existing source paths below are repository-relative within their stated owner; browser acceptance remains open.

---

## 🚀 Execution Plan

Steps 1–12 are implemented. Scoped browser and active-runtime evidence is recorded below; the broader 580-case run was aborted for fixture/runtime limits. Do not mark the feature delivered after only one surface is localized.

1. **Persist bilingual property content** — _(role: backend)_ — In `prisma/schema.prisma`, existing property schemas/mappers and an additive migration, define nullable Arabic title/description and derived search data. `tests/migration.test.ts` verifies migration preservation alongside the P3-05 coverage; verify fresh/populated migration, original values/timestamps, null defaults and repeatable backfill. Extend `property-search.ts` and `scripts/check-database.ts` together. Output: safe persistent translations with no new publish requirement.

2. **Expose translations with existing permissions** — _(role: backend)_ — Update `src/modules/properties/properties.schema.ts`, repository/DTO/service and `src/modules/audit-log/audit-log.changes.ts`; trace `property-import.repository.ts`, eligible property matches and portal saves. `tests/arabic-english-support.test.ts` covers Admin/Manager writes, Agent/client denials, blank/null/omitted fields, bounds, atomic redacted audits, rollback, English/Arabic search pages and unavailable-property exclusion. Keep CSV v1 and historical snapshots unchanged. Output: complete additive property API behavior.

3. **Localize public editorial reads** — _(role: backend)_ — Extend existing agency catalog/schema/DTO/read coordination and bounded header negotiation. Add contract-defined `resolvedLanguages` keys for agency address/hours, agent title/specialties and detail introduction/biography; validate whole-array fallback and null/empty final metadata without exposing internal variants. Test Arabic title plus English biography, English defaults, empty/missing Arabic arrays, null address, hidden profiles, exact metadata keys and locale response/cache headers. Output: reviewed Arabic editorial reads whose fallback language is unambiguous to the frontend.

4. **Publish the implemented API contract** — _(role: fullstack)_ — Update property/client-portal/lead-match/public-agency OpenAPI, including required `resolvedLanguages` shapes/nullability, audit field enums, inline chatbot property projections and the backend bundle. Reconcile frontend snapshots/generated types using the existing generator. `tests/arabic-english-support-contract.test.ts` verifies additive English compatibility, exact summary/detail metadata and all inline property projections; run `bun run api:check`. Output: one backend-owned implemented contract with no manually edited generated types.

5. **Build locale routing and auth boundaries** — _(role: frontend)_ — Pin `next-intl` and configure routing/request/navigation/layout files plus `src/proxy.ts`. Disable library locale detection AND cookie writes. Put the fixed legacy email-entry decision before normal locale routing, preserve incoming preference, and define custom writes only for approved switches/committed UI navigation. Exclude prefetches/API/assets and protect explicit locale aliases, root behavior and server-side auth guards. `tests/unit/i18n-proxy.test.ts` covers ordered proxy policy; `tests/e2e/i18n-routing.spec.ts` covers actual routing/cookie behavior. Output: safe locale resolution with one preference owner.

6. **Deliver safe switching and shared presentation** — _(role: frontend)_ — Implement the per-mounted-tree guard provider/hook/request interface, switcher, font/license and direction-aware shared UI. Register PropertyForm (including uncertainCreate), both public enquiry forms, staff LoginForm, portal AuthForm, lead/viewing/task/import forms, commission terms/dialogs, ManagerDealDetail.needsReview and SecurityLink initialization/captured-token state. Extend existing useDirtyForm integration; do not assume it already protects these forms. `tests/unit/i18n-navigation-guard.test.ts` tests aggregation/registration, cleanup and pending races; `tests/unit/i18n-presentation.test.ts` covers exact presentation/digit normalization. Real-form browser tests cover property/enquiry/login/portal recovery. Output: shared switching that cannot silently lose state or release another form's block.

7. **Complete public pages and manual content editing** — _(role: frontend)_ — Localize public discovery/detail/agency/contact/chatbot controls and both language sections in the existing property editor. Add the property-content selector and `tests/unit/bilingual-properties.test.ts`. Consume editorial `resolvedLanguages` in agency/profile/contact rendering; `tests/unit/editorial-language.test.tsx` verifies actual lang/direction attributes for Arabic title with English biography, empty arrays and null fields. Test deliberate property fallback, safe bidi/markup, cards/matches/saves, edit readback and unchanged English CSV guidance. Complete public metadata and private-route no-index behavior. Output: bilingual public content with accurately identified fallback passages.

8. **Complete client portal and secure email entry** — _(role: frontend)_ — Localize portal states and adapt safePortalReturn, registration-return.ts and server/auth navigation. Keep the non-secret return cookie compatible across prefixes and expire its old scoped copy. Complete the reserved legacy-entry flow from step 5: read the incoming cookie before writes, choose only fixed same-origin destinations, and let the browser inherit fragments through redirects whose Location omits a fragment. Only final SecurityLink mounts/captures/clears the token; register its sensitive guard during initialization. Test real verification/reset/invitation email URLs with Arabic/English/missing/invalid cookies, explicit Arabic/English aliases, preserved fragment, unchanged native allowlists and no English cookie overwrite/token query/cookie/log leakage. Also cover portal stale-account and unavailable-save sign-in returns. Output: bilingual confirmation flows that preserve both language choice and token safeguards.

9. **Localize lead and property CRM workflows** — _(role: frontend)_ — Convert lead list/detail/edit/import, pipeline, property inventory/photos/import/matching and their shared pickers/validation to feature catalogs. Keep IDs/status/filter keys and CSV content stable; map machine codes to localized labels. Verify Arabic create/edit/assign/search, numeric input and dirty/uncertain recovery with existing role-specific actions. Output: bilingual operational lead/property workflows.

10. **Localize appointments and tasks** — _(role: frontend)_ — Translate viewing/task lists, forms, calendar, status/feedback presentation and confirmations. Test next/previous day/week controls, RTL reading/focus order, localized weekdays, identical UTC/Dubai appointment boundaries and original-language snapshots/notes. Output: bilingual scheduling without shifted dates or changed permissions.

11. **Localize reporting, notifications and investigation** — _(role: frontend)_ — Cover dashboard/report controls, charts, tooltips, empty states, exact metric formatting, notification types and the activity-log field/action catalog. Preserve protected original data and audit redaction; link notifications/entities to their current locale. Test active-locale changes, unknown codes and cross-account read boundaries. Output: bilingual staff insight and recovery states.

12. **Localize commissions and financial recovery** — _(role: frontend)_ — Translate every commission form, list/detail, comparison panel, void/replacement dialog, eligibility explanation and retry/error state. Preserve original property snapshots, integer computations, versions, actor binding and submission IDs. Test Arabic partial/full collection, payment lock, lost response, failed recheck, same-field conflict, replacement and cross-tab account change. Output: full bilingual financial workflows, with switching disabled during unresolved operations.

13. **Verify all surfaces and reconcile delivery docs** — _(role: fullstack)_ — `tests/e2e/i18n-routing.spec.ts`, `i18n-public-forms.spec.ts`, `i18n-portal.spec.ts` and `i18n-crm.spec.ts`, plus focused existing suites, cover the surface/role/locale/viewport matrix. Give fixtures their own test-account namespace and disposable database; avoid shared login quotas. Check catalog keys, placeholders/plurals, dynamic errors, unknown-code fallbacks, Arabic copy, mixed text, 320/390/768/1440 layouts, keyboard and native 200% zoom. Run required gates and active-page Next DevTools checks. Reconcile specs/contracts/shared docs with a final `spec-updater` review when available; tick P3-05 only after full acceptance. Output: verified local feature and honest evidence; normal-database migration/deployment remain separately authorized operations.

---

## ✅ Acceptance Criteria

**Functional**

- [ ] Every public, portal and CRM workflow has English and Arabic application text with correct safe navigation and remembered browser preference.
- [x] Manual property translations, field-level fallback, role rules, Arabic search and editorial selection satisfy both repository specs and the backend-owned contract.
- [x] Authentication, original snapshots, notification links, CSV formats, Gregorian/Dubai dates and exact financial state remain compatible.
- [x] Dirty/pending/uncertain/token flows preserve user control and cannot silently discard or duplicate work. Actual property/enquiry/login/portal forms and parent financial recovery state register through the shared guard.
- [x] All three real legacy email links preserve the incoming Arabic preference and fragment without middleware overwrite; prefetch/cancelled changes write no preference.
- [x] Partial editorial translations carry exact resolved-language metadata and render correct per-field language/direction attributes, including empty/null and whole-array fallback.

**Non-functional** (performance, security, accessibility, reliability)

- [ ] Required Arabic copy is reviewed; catalogs have matching keys/valid placeholders and no runtime missing-message/hydration errors.
- [ ] RTL layouts, readable font, mixed text, responsive widths, keyboard/dialog/calendar interactions and native 200% zoom pass.
- [x] Locale/cookie/header inputs cannot weaken access control, redirect outside the app, expose hidden properties or mix private request state.
- [x] Migration, API parity, both required quality gates/builds and the scoped cross-repository browser matrix pass before delivery is marked verified.

---

## 🧪 Validation Plan

**Manual tests**

- Review all three areas in both languages and compare the same saved property/appointment/commission record. Verify Arabic prose, missing-content fallback, font/bidi, status distinctions and error/recovery clarity.
- Open all three real localized/legacy email links with Arabic and English cookies, inspect response/client cookie state and fragment handoff, and test actual dirty/pending/uncertain forms rather than only the hook. Inspect mixed Arabic-title/English-biography annotations. Check native zoom and keyboard focus. Inspect real active pages with Next DevTools, not an absent browser session. Use test inbox adapters; do not send live mail implicitly.

**Automated tests**

- Backend: lint, formatting, type checking, build and 438 tests in 102 files passed. The additive migration was applied only to a preview database copy; `db:check` and preservation checks covered every original column and row across 29 tables. Normal-database activation is not authorized.
- Frontend: API parity, lint, formatting, type checking, production build and an earlier 555-unit-test run in 78 files passed after final form/copy fixes; final regression verification passed 561 unit tests in 79 files and a final type check and production build. Browser evidence includes critical coverage split 39/40 plus a correct focused 2/2 capability replay; selected English regressions split 10/16, duplicate/lead replays, then final lead/property-import 4/4; reviewed Arabic CRM/portal captures at 1440/768/390/320 plus native 200%; and a final 6/6 `compact-language-controls.spec.ts` run covering public English/Arabic headers at 1440/768/390/320, 320px portal navigation, staff sign-in/account-menu control placement and live-viewing property reselection annotations. That compact suite was rerun after removal of the obsolete 88px/76px header-height override. CUA verified updated English home and Arabic-to-English switching; Next DevTools found the expected checkout, active homepage session and no configuration/session errors. After the earlier final build, Chrome focused an untouched empty Full name field on `/contact`, then switched to `/ar/contact` with no discard prompt and localized Arabic form copy; Next DevTools found the active Arabic Contact browser session. The broader 580-case run was aborted for auth-quota, concurrent-fixture and dev-runtime issues. Do not modify/delete an active `.next` output.
- Run the targeted bilingual Playwright suite and affected existing public/auth/portal/CRM/commission suites with isolated fixture accounts. Retain traces/screenshots; separate focused replays from any claimed clean full matrix. Verify rendered data/permissions and mutations, not only headings.
- Documentation verification: repository-local links, matching shared ROADMAP/TECH_STACK copies and no claim of final browser acceptance.

**Rollback / mitigation**

- Rehearse a consistent database backup and additive migration before later authorized activation. Preserve English fields, entered Arabic content and business history during rollback; never drop financial data to undo localization.
- Keep old URLs/API clients valid. Validate a safe English UI fallback for a deployment rollback and avoid exposing incomplete Arabic UI as completed P3-05.

---

## ⚠️ Risks & Open Questions

**Risks**

- **Risk:** Locale routing overwrites a legacy email preference or bypasses current `/crm` guards — _Mitigation:_ disable the library cookie writer, reserve email entries before normal routing/writes, use fixed destinations and test real Set-Cookie/fragment handoff plus live server permissions.
- **Risk:** Locale navigation loses drafts or releases another form's replay block — _Mitigation:_ explicit stable-owner guard registration across actual forms, OR aggregation, latest-state recheck, single confirmation and parent-owned uncertain-state tests.
- **Risk:** RTL/formatting alters numeric meaning or history — _Mitigation:_ exact parsers/arithmetic, Gregorian/Dubai rules, bidirectional isolation and untouched original snapshots.
- **Risk:** Missing Arabic content/messages or mislabeled fallback appears complete — _Mitigation:_ distinguish missing UI keys from deliberate content fallback, expose resolved-language metadata, inspect field annotations, review Arabic copy and leave P3-05 unchecked until every surface passes.
- **Risk:** Adding translations breaks strict DTOs, catalog variants or CSV previews — _Mitigation:_ additive schemas, generated contract parity, bounded locale negotiation and explicit unchanged CSV v1 coverage.

**Open questions** _(blockers for implementation)_

- The remaining acceptance gates are human review of all required Arabic copy and complete keyboard/dialog/calendar interaction coverage across every surface. Optional Arabic fields, per-browser preference, dirty-form confirmation, English outbound mail/CSV and original-language historical/assistant content are implemented scope decisions. Noto Sans Arabic is locally hosted with its OFL, and `next-intl` is pinned at 4.16.4.
