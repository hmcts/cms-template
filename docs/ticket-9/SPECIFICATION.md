# Ticket 9 — Solicitor application journey (condensed, single-page, on behalf of a developer)

Builds the third application-entry journey: a **solicitor** applies to join HMCTS *on behalf of* a developer. Per the project spec it is a **condensed** version of the citizen journey — all applicant questions on **one page** instead of seven — and it additionally captures the solicitor's own firm details. It ends at the same place the citizen journey does (`DRAFT → AWAITING_SPONSOR`, two `[SPONSOR]` grants, CCD proxy mirror), so the sponsor-endorsement journey (ticket 8) and caseworker review (tickets 11/12) work identically regardless of who created the case.

This is the first journey entered **from XUI**: a solicitor clicks XUI's *Create case* button and is deep-linked into this journey via the `case-create` inbound URL that ticket 3 explicitly deferred here. It is also the first `[CREATOR]` journey where the creator (the solicitor) is **not** the applicant (the developer) — a distinction that changes what `Applicant.userId` / `SolicitorDetails.solicitorUserId` carry, but nothing about the field-level access model.

Follows the ticket-6/8 pattern: file-system-routed pages, one self-contained handler per page, hardcoded back/next links, persistence through `req.db`, full en/cy, Zod at the boundary, `requireRole` / `requireCaseState` guards. **No step/flow engine** — hard constraint, consistent with tickets 6, 7 and 8. The "condensed" requirement is satisfied by putting the applicant questions on one page, not by building a configurable multi-step form.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ Overview line 22 *"Solicitors should also follow the application process on behalf of a developer. It can be a condensed version of the citizen journey with all questions on one page"*, § "User journey overview → Solicitor" lines 126–130, § "Data structure" — `Application.SolicitorDetails`, Tickets line 148), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model; `[CREATOR]` grants — a solicitor is the case creator), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (the RLS / masking the writes go through), [`../ticket-3/SPECIFICATION.md`](../ticket-3/SPECIFICATION.md) (`requireRole("solicitor")`, the solicitor login/redirect to `/solicitor`, the XUI inbound-dispatcher pattern, the `case-create` URL noted out-of-scope-until-ticket-9, `xuiCaseDetailsUrl`), [`../ticket-5/SPECIFICATION.md`](../ticket-5/SPECIFICATION.md) (`createCase`, `submitEvent`, `assignCaseRole`, `refreshCaseRoles`, the CCD event contract), [`../ticket-6/SPECIFICATION.md`](../ticket-6/SPECIFICATION.md) (the per-page journey pattern this condenses; the start-POST `withCase` create; branching/clear-on-change; the sponsor directory; `commitApplicationSubmission` / `syncApplicationToCcd` / `ApplicationSyncError` — reused verbatim).

Code to build on:
- `src/libs/case/case-service.ts` — `createDraftCase` (the citizen shell create; ticket 9 adds the solicitor variant beside it).
- `src/libs/case/application/application-service.ts` — `commitApplicationSubmission`, `syncApplicationToCcd`, `isApplicationComplete`, `loadApplication`, `loadSponsorParties`, `sponsorByRank`, `ApplicationSyncError` (**all reused unchanged** — they are already written "Citizen / solicitor").
- `src/libs/case/applicant/applicant-service.ts` — `loadApplicant`.
- `src/libs/case/sponsor/sponsor.ts` — `listApprovedDevelopers`, `resolveSponsorNames`.
- `src/pages/(citizen)/apply-to-join-hmcts/[caseRef]/(*)/*` — the seven applicant pages whose Zod field rules and en/cy copy the single solicitor page consolidates; `(check-answers)/check-answers.ts` — the closest shape for the solicitor CYA/submit (reuses the same commit+sync).
- `src/pages/(shared)/cases/[caseRef]/event/[eventId]/index.ts` — the existing XUI inbound dispatcher; the `case-create` route is its sibling.
- `src/pages/(solicitor)/solicitor.ts` + `.i18n.ts` + `.njk` — the holding page this ticket leaves in place (the solicitor case **list** is ticket 10; this ticket adds the *create* journey the list will later link to).
- `src/libs/xui-bridge/return-url.ts` — `xuiCaseDetailsUrl(caseRef, xuiBaseUri)` for the confirmation page's return-to-XUI link; `config.xui.baseUri`.
- `prisma/schema.prisma` — `SolicitorDetails` (`firmName`, `sraNumber`, `solicitorUserId`, all `@access CREATOR:CRU`) and `Application.solicitorDetails` **already exist**. `Applicant.userId` already exists. **No schema change, no migration in this ticket.**

## Goal

After this ticket, a solicitor signed in against the IDAM simulator (role `caseworker-cms-solicitor`, redirected to `/solicitor` at login per ticket 3) can:

- Arrive from XUI's *Create case* button — a `case-create` deep-link — and be dispatched into `/solicitor/apply-to-join-hmcts/{caseRef}/details` on a freshly created `DRAFT` case (CCD proxy auto-assigns `[CREATOR]` to the solicitor). For local dev, the same journey is reachable by a plain link to a start route (per the project spec: *"for now we can just make our own and manually go there"*).
- Complete a **single condensed page** capturing everything the seven citizen pages capture — applicant first/last name, date of birth, home address, previously-worked-at-HMCTS (+ conditionally-revealed dates), experience — **plus** the solicitor's firm details (firm name, SRA number). Persist the whole draft to local Postgres through `req.db` (RLS-scoped as `[CREATOR]`) on submit; save-and-return works because the page pre-fills from the persisted draft.
- Pick exactly **two** sponsors from the approved-developer directory (same `listApprovedDevelopers` the citizen uses), stored as `case_party` rows.
- Review answers on a check-your-answers page and **Submit**: the local `Case` moves `DRAFT → AWAITING_SPONSOR`, `dateSubmitted` is stamped, the CCD proxy is mirrored via `submitApplication`, and each sponsor is granted `[SPONSOR]` — the **same `commitApplicationSubmission` + `syncApplicationToCcd` the citizen journey calls**, reused verbatim.
- Land on a confirmation page showing the case reference and a **Return to your cases in XUI** link built with `xuiCaseDetailsUrl` (the professional's exit path, per ticket 3's return-journey contract).

Every page ships full en/cy content, Zod validation at the handler boundary, `requireRole("solicitor")`, and `requireCaseState("DRAFT")` on the case-scoped pages.

## Design context

**The solicitor is the case `[CREATOR]`; the developer is the applicant.** `createCase` auto-assigns `[CREATOR]` to the authenticated principal (the solicitor). So the solicitor writes every applicant field through `req.db` under the identical `CREATOR:CRU` column grants the citizen creator uses — gate 3 is unchanged, no new role, no new policy. What differs is only *whose* identity the two `userId`-shaped columns record:

- `SolicitorDetails.solicitorUserId` = the solicitor's `req.user.uid`, written once at create time (the analog of the citizen writing `Applicant.userId = uid`). This records *who acted* for audit and for the ticket-10 case list ("my cases").
- `Applicant.userId` is left **null** for solicitor-created cases. The developer being applied for is not necessarily an IDAM portal user in this flow, and the solicitor journey does not capture the developer's IDAM sub. This is deliberate and has one visible consequence, called out below.

> **Consequence of `Applicant.userId = null`:** `listApprovedDevelopers` already excludes candidates missing a `userId` (ticket 6, Deliverable 5) — a `userId`-less applicant cannot be assigned `[SPONSOR]` because `assignCaseRole` needs a uid. So a solicitor-submitted case that later reaches `APPROVED` will **not** appear in the sponsor directory. That is the correct behaviour for now (we have no developer sub to grant a role to) and requires no code change — the existing exclusion handles it. If a future ticket wants solicitor-submitted developers to be selectable sponsors, it must capture the developer's IDAM identity; that is out of scope here (noted in Out of scope). Do not invent a placeholder uid.

**"All questions on one page" is a single form, not a step engine.** The applicant data-entry page (`details`) renders every field the citizen journey spreads across `name` / `date-of-birth` / `home-address` / `previous-employment` / `previous-employment-dates` / `experience`, plus the solicitor firm fields, in one `<form>`. Validation is **one** Zod schema covering all fields; branching (previously-worked dates) is a `govuk` conditional-reveal in the template with a `superRefine` in the schema that requires the dates only when the answer is Yes. There is no `STEPS` array, no `nextStep`/`isSkipped`, no navigation module — the page knows its own single Continue target (`check-answers`) and its own Back (the start/holding surface). This is the condensed form the project spec asks for; it is emphatically not a configurable multi-step system.

**Branching clear-on-change happens on the single submit.** When previously-worked is **No**, any previously-entered `previousEmploymentFrom` / `previousEmploymentTo` are nulled in the same persistence transaction (the single-page analog of ticket 6's clear-on-change in the `previous-employment` POST). The schema does not require the dates when the answer is No; the handler nulls them so a save-and-return draft never keeps stale dates. One conditional in the one handler — no shared rule.

**Field validation rules are the citizen rules, restated once.** The single page's Zod schema uses the same rules the citizen pages already enforce (name 1–100 trimmed; DOB a valid past calendar date, applicant ≥ 16; UK postcode format; experience 10–2000 chars; previously-worked required boolean; employment dates `from ≤ to`, both in the past when present) **plus** firm name (required, trimmed, 1–200) and SRA number (required, trimmed, format per SRA — a plausible pattern, e.g. 6–8 digits; keep it simple and documented). Sponsor selection reuses the citizen `sponsors` rules (exactly two distinct, both in the approved list). Prefer restating the rules inline in the `details` page schema (CLAUDE.md: colocation, no shared `types.ts`, no generic `utils/`). Extracting shared field-level schemas into `src/libs/case/application/` is **optional** and only worthwhile if it does not require rewriting the already-shipped citizen pages — do not refactor the citizen journey as a side effect of this ticket.

**Submit reuses the citizen commit + sync verbatim.** `commitApplicationSubmission(db, caseId)` and `syncApplicationToCcd(user, submission)` are already written to be creator-agnostic (their comments read "Citizen / solicitor"): they read the applicant/application/sponsor rows through the scoped client, flip local state to `AWAITING_SPONSOR`, mirror `submitApplication` to CCD, and grant `[SPONSOR]` to each `case_party` uid. `isApplicationComplete` already gates on name/DOB/address/employment/experience/two-sponsors. The solicitor CYA POST calls **exactly these** — the only difference from the citizen CYA is the guard (`requireRole("solicitor")`) and the redirect target (a solicitor confirmation page). Do **not** duplicate the commit/sync logic. If `isApplicationComplete` should also assert the firm fields are present, extend that one function (and its callers) rather than forking it — but note the citizen path has no firm fields, so gate the firm-field check on their presence (`solicitorDetails != null`) rather than making them unconditionally required. Keep the change minimal and covered by a test.

**The case shell needs a solicitor variant of `createDraftCase`.** The citizen `createDraftCase` writes `Case` + `CcdCaseView` + `Applicant{ userId: uid }` + `Application`. The solicitor needs `Case` + `CcdCaseView` + `Applicant{ userId: null }` + `Application{ solicitorDetails: { create: { solicitorUserId: uid } } }`. Add `createSolicitorDraftCase(req, user)` beside `createDraftCase` in `case-service.ts` (or parameterise `createDraftCase` with an optional `{ solicitor: true }` — pick whichever reads cleaner without a boolean-trap; a distinct named function is preferred). It calls the same `createCase(user, {})` (authorised for `caseworker-cms-solicitor` — verified in `AuthorisationCaseEvent.json`), mints the local `Case.id`, opens one `withCase({ id: user.uid, roles: [CREATOR], parties: [] }, caseId, …)`, creates the four rows, then `refreshCaseRoles(req, ccdId)`. All inserts satisfy the case-scoped `WITH CHECK` because `app.case_id = caseId`. No bypass. Export from `#case`.

**XUI inbound `case-create` dispatcher.** Ticket 3 deferred the `:base/cases/case-create/:jurisdiction/:caseType/:eventId` inbound URL to this ticket. XUI's *Create case* button deep-links a professional into a decentralised frontend to start a new case. Add a route mirroring the existing `cases/[caseRef]/event/[eventId]` dispatcher shape:

```
src/pages/(shared)/cases/case-create/[jurisdiction]/[caseType]/[eventId]/index.ts
```

- `GET`, guarded `requireRole("solicitor")` (only solicitors create via XUI in this service; caseworkers review, they don't create applications).
- Dispatch on `eventId`: for `createCase` (the CMS create event id) → call `createSolicitorDraftCase(req, req.user)` and `302 → /solicitor/apply-to-join-hmcts/{caseRef}/details`. Unknown event id → `404` `_errors/unknown-event` (same surface the existing dispatcher uses).
- `expected_sub` on the inbound URL is already handled globally by `validateExpectedSub` (ticket 3) — no per-route work.
- Each hit genuinely creates a new case (that is what *Create case* means); there is no "resume my draft" here (that is the solicitor case list, ticket 10). Note this — a double-click could create two shells; accept it for now (a solicitor abandoning an empty draft is harmless and the case list will show it), do not build dedup.

**Local dev entry point.** Because the XUI handoff mechanism is a project non-goal ("just assume it can be done"), also provide a plain start route so the journey is reachable without XUI: `src/pages/(solicitor)/apply-to-join-hmcts/(start)/start.ts` — `GET` renders a short intro + **Start now**, `POST` calls `createSolicitorDraftCase` and redirects to `.../details`. This is the manual path the project spec explicitly allows; it shares the create logic with the XUI dispatcher, so there is one create code path with two entry points.

**Route layout.** Under the existing `(solicitor)` group (ticket 3 mounts `solicitor/apply-to-join-hmcts/*` on `requireRole("solicitor")` and `solicitor/case/[caseRef]/*` on `requireRole("solicitor") + prismaClient()`):

```
src/pages/(solicitor)/apply-to-join-hmcts/
├── (start)/
│   ├── start.ts            # GET intro; POST createSolicitorDraftCase → redirect to details
│   ├── start.njk
│   └── start.i18n.ts
└── [caseRef]/
    ├── (details)/          # THE condensed single page — every applicant field + firm fields + sponsors
    │   ├── details.ts
    │   ├── details.njk
    │   └── details.i18n.ts
    ├── (check-answers)/     # summary + Submit (reuses commit + sync)
    │   ├── check-answers.ts
    │   ├── solicitor-check-answers.njk   # basename-qualified (ticket 8 amendment: res.render resolves by basename)
    │   └── check-answers.i18n.ts
    └── (confirmation)/
        ├── confirmation.ts
        ├── solicitor-confirmation.njk    # basename-qualified
        └── confirmation.i18n.ts
```

> **Router conventions to confirm during implementation** (both are documented ticket-8 amendments): (1) `()` route-group folders are stripped from the URL, so `sponsor/` was made a real segment there — the solicitor journey uses a real `apply-to-join-hmcts/` and `[caseRef]/` segment with `()` groups only for the individual leaf pages, giving `/solicitor/apply-to-join-hmcts/{caseRef}/{page}`. (2) `res.render` resolves templates by **basename** across the whole `pages/` search path, so `check-answers.njk` / `confirmation.njk` would collide with the citizen journey's templates — qualify the solicitor ones (`solicitor-check-answers.njk`, `solicitor-confirmation.njk`). `details`/`start` are unique. Match whatever the sibling pages actually do at implementation time.

Every case-scoped page mounts:

```ts
export const GET  = [requireRole("solicitor"), prismaClient(), requireCaseState("DRAFT"), handler];
export const POST = [requireRole("solicitor"), prismaClient(), requireCaseState("DRAFT"), submit];
```

`requireCaseState("DRAFT")` means a submitted case 409s out of the journey (identical to the citizen contract). The confirmation page is guarded `requireCaseState("AWAITING_SPONSOR")` (the state the case is in after submit), mirroring the citizen confirmation.

## Deliverables

### 1. `createSolicitorDraftCase` (`src/libs/case/case-service.ts`, exported from `#case`)

```ts
export async function createSolicitorDraftCase(req: Request, user: CmsUser): Promise<{ caseRef: string }>;
```

- `createCase(user, {})` → `{ caseRef, ccdId }` (CCD assigns `[CREATOR]` to the solicitor; `createCase` is authorised for `caseworker-cms-solicitor`).
- Mint `Case.id` (uuid); one `withCase({ id: user.uid, roles: [CREATOR], parties: [] }, caseId, db => …)` creating: `Case{ id, reference: caseRef, state: DRAFT }`, `CcdCaseView{ caseId, state: DRAFT, ccdRef: ccdId }`, `Applicant{ caseId, userId: null }`, `Application{ caseId, solicitorDetails: { create: { caseId, solicitorUserId: user.uid } } }`.
- `await refreshCaseRoles(req, ccdId)` so `[CREATOR]` enters `session.caseRoles[ccdId]` for the next request.
- Return `{ caseRef }`. No `withBypass`. Colocated unit test with `createCase`/`refreshCaseRoles` mocked, asserting `Applicant.userId` is null and `SolicitorDetails.solicitorUserId` is the solicitor uid.

### 2. XUI `case-create` inbound dispatcher (`src/pages/(shared)/cases/case-create/[jurisdiction]/[caseType]/[eventId]/index.ts`)

- `GET`, `requireRole("solicitor")`. On `eventId === "createCase"` → `createSolicitorDraftCase(req, req.user)` then `302 → /solicitor/apply-to-join-hmcts/{caseRef}/details`. Else `404` `_errors/unknown-event` (`{ en, cy, eventId }`).
- Colocated `index.i18n.ts` and `index.test.ts` (dispatches known event → create + redirect; unknown → 404). `createSolicitorDraftCase` mocked.

### 3. Solicitor start page (`(start)/start.ts`)

- `GET`: render intro + eligibility copy ("You are applying on behalf of a developer. You'll need their details, the dates of any previous HMCTS employment, and two current HMCTS developers willing to sponsor them") + **Start now** (POSTs here).
- `POST`: `createSolicitorDraftCase(req, req.user)` → `302 → /solicitor/apply-to-join-hmcts/{caseRef}/details`.
- Guards: `requireRole("solicitor")` only (no `:caseRef` yet). Full en/cy.

### 4. Condensed details page (`[caseRef]/(details)/details.ts`) — the single form

- **GET**: read `Applicant` (+ `Address`), `Application` (+ `SolicitorDetails`), and sponsor `case_party` rows through `req.db`; pre-fill every field. Render one form with GOV.UK components: name inputs, `govukDateInput` DOB, address inputs, previously-worked `govukRadios` with a **conditional reveal** for the two employment-date inputs, `govukCharacterCount` experience, firm-name + SRA-number inputs, and the two sponsor selects (`listApprovedDevelopers(req.user.uid)` — pass the solicitor's uid as the exclusion, though a solicitor is never in the developer list; keep the signature consistent). If fewer than two approved developers exist, render the same "cannot proceed" state the citizen `sponsors` page uses.
- **POST**: validate the whole form with one Zod schema (Design context for the rules; `superRefine` requires employment dates only when previously-worked is Yes, and validates exactly-two-distinct-in-list sponsors). On failure → re-render with `govukErrorSummary` + inline errors, HTTP 200, no write. On success → persist everything in **one** `req.dbTx` transaction: upsert `Applicant` name/DOB/`email?`, upsert `Address` and link it, upsert `Application` previously-worked/experience (**null the employment dates when the answer is No**), upsert `SolicitorDetails` firm name/SRA, and write the two sponsor `case_party` rows (reuse the citizen `sponsors` page's locked upsert-by-rank pattern — the `SELECT … FOR UPDATE` guard against concurrent submits and post-DRAFT writes). Redirect → `check-answers`.
- Guards: full stack (`requireRole("solicitor"), prismaClient(), requireCaseState("DRAFT")`). Full en/cy incl. **every** validation message.

### 5. Check-your-answers + submit (`[caseRef]/(check-answers)/check-answers.ts`)

- **GET**: read applicant/application/solicitor-details/sponsors through `req.db`; render a `govukSummaryList` of every answer (including firm name / SRA and the two resolved sponsor names via `resolveSponsorNames`) with **Change** links back to `details`. Omit the employment-dates row when previously-worked is false. Missing required answers render "Not provided" with a Change link (the page doubles as the resume view, same as the citizen CYA). Show **Submit application** only when complete.
- **POST** (submit): reuse the citizen path exactly — `const submission = await req.dbTx(db => commitApplicationSubmission(db, req.caseId)); await syncApplicationToCcd(req.user, submission);` wrapped so a caught `ApplicationSyncError` logs and proceeds (local is the system of record), anything else propagates. Redirect → `confirmation`.
- Guards: full stack. `solicitor-check-answers.njk` template.

### 6. Confirmation page (`[caseRef]/(confirmation)/confirmation.ts`)

- `GET`, guarded `requireRole("solicitor"), prismaClient(), requireCaseState("AWAITING_SPONSOR")`. Shows "Application submitted", the case reference, what-happens-next copy (the two sponsors will be asked to provide a supporting statement), and a **Return to your cases in XUI** link built with `xuiCaseDetailsUrl(caseRef, config.xui.baseUri)` — the professional exit path. `solicitor-confirmation.njk`.

### 7. `isApplicationComplete` — optional firm-field extension

- If completeness should assert the solicitor firm fields, extend `isApplicationComplete` (`application-service.ts`) to require `firmName` + `sraNumber` **only when `solicitorDetails` is present** (so the citizen path, which has none, is unaffected). Update its callers and its unit test. If the check reads cleaner left as-is (firm fields validated only at the page boundary), skip this and note the decision. Either way, do not fork the function.

### 8. i18n

- Per-page `en` / `cy` colocated (`start.i18n.ts`, `details.i18n.ts`, `check-answers.i18n.ts`, `confirmation.i18n.ts`): titles, all field labels/hints (applicant fields, firm name, SRA number, sponsors), the conditional-reveal legend, every Zod validation message, button text, CYA row labels, confirmation + return-to-XUI copy.
- Reuse `src/locales/{en,cy}.ts` shared furniture (`continue`, `back`, `submit`, `change`, `errorSummaryTitle`). Where the solicitor page re-uses citizen field copy (name, DOB, address, experience labels/messages), copy the strings rather than importing across journeys — colocation over a shared journey-copy module (CLAUDE.md). Welsh complete, not placeholder.

### 9. Tests

- **Unit** (colocated, Prisma + `#ccd-client` mocked):
  - `createSolicitorDraftCase`: creates the four rows; `Applicant.userId` null; `SolicitorDetails.solicitorUserId` = solicitor uid; `refreshCaseRoles` called with the ccd id.
  - `case-create` dispatcher: known event → create + redirect to `.../details`; unknown event → 404.
  - `details` Zod: valid/invalid per field (name length, DOB age boundary + past, postcode format, experience length, previously-worked required, `from ≤ to`, firm name required, SRA format, exactly-two-distinct sponsors). Clear-on-change: previously-worked No nulls the dates on persist.
  - `check-answers` submit: reuses `commitApplicationSubmission` + `syncApplicationToCcd`; a thrown `ApplicationSyncError` proceeds to confirmation and does not rethrow; other errors propagate. Incomplete draft re-renders instead of submitting.
  - `isApplicationComplete` (if extended): firm fields required when `solicitorDetails` present, ignored when absent (citizen path still passes).
- **Integration** (`test/integration/`, real Postgres + RLS): a `[CREATOR]` solicitor writes the full applicant + firm + sponsor graph through a scoped transaction and reads it back; the writes are audit-logged; a solicitor cannot read another case's draft (case-scoped RLS). Optionally assert `Applicant.userId = null` does not break `commitApplicationSubmission` (sponsors still resolve from `case_party`, whose uids are the sponsors', not the applicant's).
- **E2E** (`test/e2e/`, Playwright against `yarn deps:up`): solicitor signs in → reaches `/solicitor` → enters the journey (via the local start route; assert the `case-create` inbound dispatcher also lands on `.../details`) → completes the single details page (incl. the Yes-branch reveal and the No-skip) → picks two seeded sponsors → CYA → submit → confirmation shows the reference and a return-to-XUI link. Assert the case reaches `AWAITING_SPONSOR`. A save-and-return check: reload `details` mid-entry and see persisted values.

## Out of scope

- **Solicitor case list / "my cases"** and the solicitor case-view page — ticket 10. This ticket only *creates* applications; the list that shows them (and links back into this journey to resume a draft) lands next. The `SolicitorDetails.solicitorUserId` written here is what ticket 10 will filter "my cases" on.
- **Real XUI handoff mechanism** (how XUI actually deep-links and how the return URL is honoured) — project-spec non-goal ("just assume it can be done"). This ticket implements the cms-template side of the contract (inbound `case-create` dispatcher, outbound `xuiCaseDetailsUrl` link) and is reachable manually via the local start route.
- **Capturing the developer's IDAM identity** so a solicitor-submitted approved case becomes a selectable sponsor — deliberately deferred; `Applicant.userId` stays null and such cases don't appear in the sponsor directory (handled by the existing `userId`-less exclusion). No placeholder uid.
- **Sponsor endorsement / caseworker review** — tickets 8 (already done) / 11 / 12; a solicitor-created case flows through them unchanged because it reaches `AWAITING_SPONSOR` identically to a citizen case.
- **Any journey/step/flow engine, show-conditions framework, or shared multi-step config** — hard constraint, consistent with tickets 6/7/8. The condensed form is one page with one Zod schema and one conditional reveal.
- **Schema changes** — none. `SolicitorDetails`, `Application.solicitorDetails`, and `Applicant.userId` already exist. The only reuse-driven code change permitted to a shared function is the optional, backward-compatible `isApplicationComplete` extension (Deliverable 7).
- **Refactoring the citizen journey** to share Zod field schemas or copy — do not; restate the rules in the solicitor page. Optional shared-schema extraction only if it touches no citizen page.
- **Retry/rollback saga** around submit — thin failure handling only, exactly as ticket 6 (reused verbatim).
- **Supporting-document upload, Gov Notify, work allocation** — project-spec non-goals.

## Acceptance

- A solicitor signed in (`caseworker-cms-solicitor`) reaching the journey — via the XUI `case-create` inbound dispatcher **or** the local start route — creates exactly one local `Case` (`DRAFT`) with `Applicant.userId = null`, `SolicitorDetails.solicitorUserId = <solicitor uid>`, and a CCD proxy case; `session.caseRoles[ccdId]` contains `[CREATOR]`; and lands on `.../{caseRef}/details`.
- The `details` page captures every applicant field the citizen journey captures **plus** firm name and SRA number on one page, validates them with one Zod schema (with the employment-dates conditional reveal), and persists the whole draft through `req.db` (RLS as `[CREATOR]`); reloading the page shows saved values; answering **No** to previously-worked clears any stored employment dates.
- The sponsors control lists only `APPROVED`-case developers, never the solicitor; selecting other than two distinct sponsors is rejected with a Welsh/English error.
- **Submit** calls the same `commitApplicationSubmission` + `syncApplicationToCcd` as the citizen journey: local `Case → AWAITING_SPONSOR`, `dateSubmitted` stamped, `submitApplication` pushed to CCD (proxy → `AwaitingSponsor`), `CcdCaseView` updated, both sponsors granted `[SPONSOR]`. A CCD-sync failure leaves the local submission standing (local is the system of record); the failure is logged and the solicitor still reaches confirmation.
- The confirmation page shows the case reference and a **Return to your cases in XUI** link built with `xuiCaseDetailsUrl`.
- All journey pages carry `requireRole("solicitor")`; case-scoped pages carry `requireCaseState("DRAFT")` (confirmation `AWAITING_SPONSOR`); a non-`DRAFT` case 409s; an anonymous user is redirected to `/login`; a citizen hitting a `/solicitor/*` page is 403'd.
- No schema migration is introduced. `Applicant.userId` null does not break submission (sponsors resolve from `case_party`).
- Complete `en` + `cy` content on every page including all validation messages.
- `yarn build:server`, `yarn test`, `yarn test:integration`, `yarn lint` pass; the E2E solicitor journey (start → single details page → two sponsors → CYA → submit → confirmation, reaching `AWAITING_SPONSOR`) and the `case-create` dispatcher entry pass against `yarn deps:up`.

## Status

**Implemented.** All acceptance criteria met. `yarn build:server` and `yarn lint` are clean (one pre-existing `cft-ui-component-lib` warning, unrelated). 202 unit tests pass (new: `createSolicitorDraftCase`, the `case-create` dispatcher, the `details` page, the solicitor `check-answers` submit), 28 integration tests pass (new `solicitor-application.test.ts` — a `[CREATOR]` solicitor writes/reads the full applicant + firm + sponsor graph through a scoped transaction, `Applicant.userId` stays null, case-scoped RLS holds), and 20 E2E tests pass (3 new solicitor scenarios: full condensed journey → submit → confirmation with the return-to-XUI link; the XUI `case-create` deep-link landing on `/details`; save-and-return pre-fill).

Files:

- `src/libs/case/case-service.ts` — `createSolicitorDraftCase` (Applicant.userId null; SolicitorDetails.solicitorUserId = solicitor uid); exported from `#case`.
- `src/pages/(shared)/cases/case-create/[jurisdiction]/[caseType]/[eventId]/` — the XUI `case-create` inbound dispatcher (ts/i18n/test); `createCase` event → create + redirect to `.../details`, unknown → 404.
- `src/pages/(solicitor)/solicitor/apply-to-join-hmcts/(start)/` — local start page (ts/njk/i18n).
- `src/pages/(solicitor)/solicitor/apply-to-join-hmcts/[caseRef]/(details|check-answers|confirmation)/` — the three journey pages; `details` is the single condensed form (one Zod schema, employment conditional-reveal, clear-on-change, one locked persistence transaction). Submit reuses `commitApplicationSubmission` + `syncApplicationToCcd` verbatim.
- Tests: `test/integration/solicitor-application.test.ts`; `test/e2e/tests/solicitor-application.spec.ts`.

**Notes / decisions during implementation:**

1. **Router layout.** The starter strips `()` route-group folders from URLs and puts every `pages/` subdir on the nunjucks search path (basename resolution). To get `/solicitor/apply-to-join-hmcts/...` the journey uses a real `solicitor/` segment inside `(solicitor)/`; templates are basename-prefixed (`solicitor-start.njk`, `solicitor-details.njk`, `solicitor-check-answers.njk`, `solicitor-confirmation.njk`) to avoid collisions with the citizen journey's `start.njk` / `check-answers.njk` / `confirmation.njk`.
2. **Shell creation.** Application owns the `SolicitorDetails` FK, so `createSolicitorDraftCase` creates the details row first and links by id (`solicitorDetailsId`) — Prisma rejects mixing a scalar `caseId` with a nested relation create.
3. **`isApplicationComplete` left unchanged (Deliverable 7 skipped).** The firm fields are captured on the same single page in the same transaction as every other field, so they can never be missing in isolation; boundary validation on `details` is sufficient and the shared function stays citizen-safe. No fork, no backward-compatible extension needed.
4. **Confirmation return link uses the CCD ref.** XUI addresses cases by CCD reference, so the confirmation page reads `ccdView.ccdRef` (falling back to the local reference) for `xuiCaseDetailsUrl`.
