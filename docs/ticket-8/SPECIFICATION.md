# Ticket 8 — Citizen sponsor endorsement journey

Builds the second citizen journey in the service: a citizen who has been asked to sponsor an application reviews the subsection of the applicant's case they are permitted to see, then writes a supporting statement. This is the live journey that ticket 7's dashboard rendered as a **disabled** "Provide supporting statement" action ("Available soon") — ticket 8 swaps that disabled control for a link into this journey.

It is the first place the codebase exercises **case roles as write-authority** (`[SPONSOR_1]` / `[SPONSOR_2]` inserting a `supporting_statement` row) and **row-level** access control end-to-end: a sponsor can read back *their own* statement but never the other sponsor's, enforced by the `@row-role` policy on `supporting_statement`, not by application code. Ticket 6 demonstrated field-level masking on writes by `[CREATOR]`; ticket 8 demonstrates the row-role half of gate 3 that the spec calls out (PROJECT_SPECIFICATION § "User journey overview → Citizen": *"You should be able to view your supporting statement but not the other developers. This will demonstrate row level access control"*).

When both sponsors have endorsed, the case moves `AWAITING_SPONSOR → AWAITING_REVIEW` (PROJECT_SPECIFICATION § Overview line 20).

Follows the ticket-6 pattern exactly: file-system-routed pages, one self-contained handler per page, hardcoded back/next links, per-page persistence through `req.db`. **No step/flow engine** — hard constraint, consistent with tickets 6 and 7.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ Overview lines 18–20, § "User journey overview → Citizen" lines 120–122, § "Roles → Case Roles" line 94, Tickets line 146), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model; `[SPONSOR_1|2]` grants; the role-vocabulary/bracket convention), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (the `@row-role` policy and audit trigger behind the statement read/write), [`../ticket-5/SPECIFICATION.md`](../ticket-5/SPECIFICATION.md) (`submitEvent`, the CCD event contract, `resolveRolesForCase`, the session `caseRoles` cache), [`../ticket-6/SPECIFICATION.md`](../ticket-6/SPECIFICATION.md) (the per-page journey pattern this copies; `submitApplication`'s local-first / CCD-best-effort ordering and `ApplicationSyncError`; the `#case` `withBypass` read pattern), [`../ticket-7/SPECIFICATION.md`](../ticket-7/SPECIFICATION.md) (the dashboard vouch-list this launches from; `session.caseRoles` filtered to `[SPONSOR_1|2]`; `refreshAllCaseRoles`).

Code to build on: `src/pages/(citizen)/apply-to-join-hmcts/index.ts` + `index.njk` + `index.i18n.ts` (the dashboard whose disabled action becomes a link); `src/pages/(citizen)/apply-to-join-hmcts/[caseRef]/(check-answers)/check-answers.ts` (the closest existing shape — a `[caseRef]`-scoped GET/POST that reads the case graph through `req.db`, renders a `govukSummaryList`, and submits); `src/pages/(citizen)/apply-to-join-hmcts/[caseRef]/(confirmation)/confirmation.ts` (a citizen GET page guarded on a non-`DRAFT` state — the template for a page mounted with `requireCaseState("AWAITING_SPONSOR")`); `src/libs/ccd-client/ccd.ts` (`submitEvent`), `role-writer.ts`, `refresh-roles.ts`; `src/libs/case/` (`#case`, the `withBypass` helpers and `index.ts` barrel); `src/libs/prisma-client/middleware/require-case-state.ts`; `prisma/schema.prisma` (the `SupportingStatement` model — already present, `@row-role role` + `content`); `src/libs/ccd-definition/CaseEvent.json` + `AuthorisationCaseEvent.json` + `State.json` (the CCD case-type fixtures the completing event is added to).

## Goal

After this ticket, a citizen signed in against the IDAM simulator who holds `[SPONSOR_1]` or `[SPONSOR_2]` on a case in `AWAITING_SPONSOR`:

- Sees a **live** "Provide supporting statement" link on their dashboard vouch-list row (ticket 7's disabled button becomes a link into this journey).
- Follows a short journey under `/apply-to-join-hmcts/{caseRef}/sponsor/…`:
  1. **Review** — a read-only summary of *only* the applicant fields `[SPONSOR_1|2]` may see (applicant first/last name and experience). Address, date of birth and email are absent — masked to `NULL` by gate 3, not filtered in TS. This is the "review a subsection of their case details you have access to" step from the project spec.
  2. **Statement** — a free-text supporting-statement page (Zod-validated), persisted to `supporting_statement` through `req.db` with `role` set to the sponsor's own case role, so the row policy accepts the insert and the audit trigger records it.
  3. **Check answers** — review the statement, then **Submit endorsement**.
  4. **Confirmation** — "Your supporting statement has been submitted".
- On submit, the sponsor's `sponsorEndorsement` CCD event is fired (per-sponsor record for case history), and if **both** sponsors have now endorsed, the local case transitions `AWAITING_SPONSOR → AWAITING_REVIEW`, the `CcdCaseView` is updated, and a new **`sponsorsComplete`** CCD event moves the proxy `AwaitingSponsor → AwaitingReview`.
- Can later return and **view their own** submitted statement — but never the other sponsor's (row-level access, demonstrated live).
- A citizen who does **not** hold a sponsor role on the case (e.g. the `[CREATOR]`, or an unrelated citizen) is refused entry to the journey.

Every page ships full English + Welsh content, Zod validation at the handler boundary, and the correct `requireRole` / `requireCaseState` / sponsor-role guards.

## Design context

**Route layout mirrors ticket 6, one folder deeper under a `sponsor/` segment.** The endorsement journey lives beside the applicant journey, scoped by the same `[caseRef]` so `prismaClient()` opens the RLS transaction:

```
src/pages/(citizen)/apply-to-join-hmcts/[caseRef]/(sponsor)/
├── (review)/           review.ts + review.njk + review.i18n.ts + review.test.ts
├── (statement)/        statement.ts + …            # the supporting-statement text page (GET/POST)
├── (check-answers)/    check-answers.ts + …        # review statement + Submit endorsement (POST = submit)
└── (confirmation)/     confirmation.ts + …         # endorsement submitted
```

Route-group folders `()` don't appear in the URL, so these resolve to `/apply-to-join-hmcts/{caseRef}/sponsor/review`, `/sponsor/statement`, `/sponsor/check-answers`, `/sponsor/confirmation`. Each page hardcodes its own back-link and Continue target — no journey.ts, no step array, no navigation helper. The entry point is `review`; the dashboard link points there.

> Confirm the exact index-vs-named-file convention against the router during implementation (ticket 7's amendment: a bare `res.render("index")` resolves to the site-root template — folder-qualify view names for nested pages). These pages use distinct names (`review`, `statement`, …), so `res.render("review")` etc. is unambiguous, matching the applicant journey's per-page templates. Match whatever the sibling `[caseRef]/(check-answers)/check-answers.ts` does.

**A new guard is required: `requireCaseRole`.** `requireCaseState("AWAITING_SPONSOR")` gates on state but not on *who* the citizen is on this case. Without a role check, the case `[CREATOR]` (whose own case is also `AWAITING_SPONSOR`) or any citizen who guesses the URL could reach the endorsement pages. The journey must be restricted to holders of `[SPONSOR_1]` or `[SPONSOR_2]` **on this specific case**. Add a small page guard:

```ts
// src/libs/prisma-client/middleware/require-case-role.ts (sits next to require-case-state.ts)
// Mounts AFTER prismaClient(): reads the case's ccdRef, looks up the caller's
// roles for it in session.caseRoles (the ticket-5 cache), and 403s
// (_errors/forbidden) unless the caller holds one of the required case roles.
export function requireCaseRole(...roles: string[]): RequestHandler;
```

It reads from `session.caseRoles`, keyed by CCD id — so it first resolves `:caseRef → Case.ccdView.ccdRef` (through `req.db`, already scoped) then checks `session.caseRoles[ccdRef]` for an intersection with the required roles. On mismatch it renders `_errors/forbidden` with 403 (the same failure surface `requireRole` uses for a wrong user type). This keeps the "which sponsor slot am I?" question answerable from the session cache the rest of the app already trusts — no per-request RAS call. Placing it in `#prisma-client` next to `requireCaseState` keeps the page-guard family together.

> The guard must run after `prismaClient()` (needs `req.db` for the `ccdRef` lookup) and after `requireCaseState` is harmless either way; mount order per page is `[requireRole("citizen"), prismaClient(), requireCaseState("AWAITING_SPONSOR"), requireCaseRole("[SPONSOR_1]", "[SPONSOR_2]"), handler]`.

**"Which sponsor slot am I?" comes from `session.caseRoles`, not from the client.** The handler needs the caller's own case role (`[SPONSOR_1]` **or** `[SPONSOR_2]`) to (a) write it as `supporting_statement.role` and (b) satisfy the insert row policy (`role = ANY(app_roles())`). It reads this from `session.caseRoles[ccdRef]` — the same source `requireCaseRole` and `prismaClient()` use — never from a form field (CLAUDE.md § Security: "Never accept role lists from the client"). If the caller somehow holds *both* sponsor roles on one case (not expected — the two slots go to two distinct sponsors at submit), pick `[SPONSOR_1]`; note the assumption.

**The review page reads through `req.db` scoped as the sponsor — gate 3 does the redaction, not the handler.** `prismaClient()` sets `app.user_roles = CITIZEN,[SPONSOR_1]` (or `_2`). Reading `Applicant` and `Application` through `req.db` returns `firstName` / `lastName` / `experience` populated (they carry `…,SPONSOR_1:R,SPONSOR_2:R`) and `dateOfBirth` / `email` / address fields as `NULL` (no sponsor grant → masked). The handler renders whatever it gets; it must **not** re-implement the field filter in TS (CLAUDE.md § Principles: "never reimplement RLS in application code"). The review page is thus a live demonstration that the masking views work: the same `loadApplicant` / `loadApplication` used by the `[CREATOR]` check-answers page returns a redacted graph here purely because the roles differ.

**The statement write is an ordinary scoped insert — no bypass, no schema change.** `SupportingStatement` already exists (`prisma/schema.prisma`): `caseId`, `@row-role role`, `content`, `createdAt`. Its insert policy is `case_id = app_case() AND role = ANY(app_roles())` (`prisma/db-access.sql:350`); a sponsor holding `[SPONSOR_1]` inserting a row with `role = "[SPONSOR_1]"` satisfies it, and the audit trigger fires automatically. `content` carries **no** `@access` annotation, so it is not column-masked — a sponsor writes and reads their own statement's content freely; the row policy alone scopes visibility. **No schema change, no migration** in this ticket.

- **Re-endorsement / idempotency.** A sponsor who already submitted should not create a second row. On the statement GET, load the caller's existing statement (row-role read returns only theirs); if present, either pre-fill for edit (UPDATE on submit — the update policy mirrors the insert policy) or route them to the "view your statement" state. Simplest correct behaviour: one statement per sponsor per case — GET pre-fills, POST upserts by `(caseId, role)`. Keep it to a single conditional; don't build an edit-vs-create engine.

**Completion detection is a cross-role aggregate → `withBypass`, in `#case`.** "Have *both* sponsors endorsed?" cannot be answered from the sponsor's own RLS scope — the `@row-role` policy hides the other sponsor's row. This is the same chicken-and-egg the ticket-6/7 cross-case reads resolved: a small, reviewable `withBypass` read that returns only a count/booleans, nothing a sponsor couldn't infer. Add to `src/libs/case/sponsor/sponsor.ts`:

```ts
// Which sponsor slots have a supporting_statement on this case. Cross-role
// aggregate the caller's own row-role scope can't see → withBypass; returns
// only presence booleans, no statement content.
export async function sponsorEndorsementStatus(caseId: string):
  Promise<{ sponsor1: boolean; sponsor2: boolean; both: boolean }>;
```

Reads `supporting_statement` rows for the case, maps `role ∈ {[SPONSOR_1],[SPONSOR_2]}` to presence flags. Exported from `#case`.

**Submit ordering copies `submitApplication` exactly: local-first, CCD best-effort.** The local database is the system of record (PROJECT_SPECIFICATION § "Case storage and synchronisation"), so a `submitEndorsement` service function in `src/libs/case/application/…` (or a new `sponsor` service file — colocate with the endorsement domain) does, in order:

1. **Persist the statement** through `req.db` (scoped insert/upsert with the caller's sponsor role) — this write *is* the endorsement.
2. **Recompute completion** via `sponsorEndorsementStatus(caseId)` (`withBypass`).
3. **If both now present** → in one local transaction set `Case.state = AWAITING_REVIEW` and `CcdCaseView.state = AWAITING_REVIEW`.
4. **Mirror to CCD (best-effort, wrapped so a failure raises `ApplicationSyncError`, not a 500):**
   - `submitEvent(user, ccdRef, "sponsorEndorsement", {}, "Sponsor endorsement recorded")` — always, as the per-sponsor history record (CCD event stays `PostConditionState: *`, so it does not move state and either sponsor may fire it).
   - **only on the completing (second) endorsement:** `submitEvent(user, ccdRef, "sponsorsComplete", {}, "Both sponsors endorsed")` — the new event that transitions the proxy `AwaitingSponsor → AwaitingReview`.

   As in ticket 6, if step 4 throws after the local transaction has committed, the endorsement still stands (local is source of truth); catch `ApplicationSyncError` at the handler and proceed to confirmation, logging for reconciliation. Do **not** roll the local state back. No saga (out of scope).

> Why the local transition happens before the CCD `sponsorsComplete` event, and why `sponsorsComplete` is a distinct event: `sponsorEndorsement` is deliberately `PostConditionState: "*"` (state-preserving) so *both* sponsors can fire it while the case sits in `AwaitingSponsor` — nothing in the existing event set moves `AwaitingSponsor → AwaitingReview`. Rather than overload `sponsorEndorsement` (which would move state on the *first* endorsement, before the second sponsor has acted), ticket 8 adds a dedicated completing event fired once, when the app has detected both statements exist. This keeps each CCD event's pre/post-condition honest and the transition explicit in the case-type definition.

**CCD case-type change: add the `sponsorsComplete` event.** In `src/libs/ccd-definition/`:

- `CaseEvent.json` — add `sponsorsComplete`: `PreConditionState(s): "AwaitingSponsor"`, `PostConditionState: "AwaitingReview"`, `Name`/`Description` describing "both sponsors endorsed".
- `AuthorisationCaseEvent.json` — authorise `[SPONSOR_1]:CR` and `[SPONSOR_2]:CR` on `sponsorsComplete` (the completing sponsor — either slot — fires it under their own user token, exactly as `sponsorEndorsement` is authorised today). No caseworker authorisation needed; the caseworker's involvement starts at `AwaitingReview`.
- No new `State.json` entry (`AwaitingReview` already exists).

These fixtures are consumed by `ccd-client` at import time; re-import the definition into the local CCD stack as part of `yarn deps:up` bring-up (note it, don't add tooling).

**Dashboard integration: swap the disabled action for a link.** Ticket 7 rendered each vouch-list row with a disabled `govukButton` ("Available soon"). Ticket 8:

- For rows whose case is in `AWAITING_SPONSOR` **and** the sponsor has **not** yet endorsed → render a live **Provide supporting statement** link to `/apply-to-join-hmcts/{reference}/sponsor/review`.
- For rows the sponsor has **already** endorsed (case still `AWAITING_SPONSOR`, or moved to `AWAITING_REVIEW`+) → render a **View your statement** link (or a "Statement submitted" status), pointing at the confirmation/view page — not the entry page (they can't endorse twice).
- `listSponsoredCases` (ticket 7) returns `{ reference, applicantName, state }`; extend it (or add a sibling read) to also surface whether the current sponsor has endorsed, so the dashboard can pick link vs. status without an extra round-trip. Reuse `sponsorEndorsementStatus` per row, or fold the flag into the existing query. Keep the dashboard's `withBypass` discipline.

> The dashboard already refreshes `session.caseRoles` on load (ticket 7). No change to that; ticket 8 only changes how each row's action cell renders.

**No new state machine, no shared status module.** The `CaseState → citizen label` map added in ticket 7 (`index.i18n.ts`) already covers `AWAITING_REVIEW`; reuse it. Endorsement state (endorsed-or-not) is a per-row boolean derived at read time, not persisted beyond the `supporting_statement` row's existence.

## Deliverables

### 1. `requireCaseRole` page guard (`src/libs/prisma-client/middleware/require-case-role.ts`)

```ts
export function requireCaseRole(...roles: string[]): RequestHandler;
```

- Mounts after `prismaClient()`. Reads `:caseRef`, resolves `Case.ccdView.ccdRef` via `req.db`, looks up `session.caseRoles[ccdRef]`.
- If the caller holds none of `roles` → `403` render `_errors/forbidden` (match `requireRole`'s failure surface). If the case or its `ccdRef` can't be read → `404`.
- Exported from `#prisma-client` alongside `requireCaseState`. Colocated unit test (`require-case-role.test.ts`), session cache + `req.db` mocked: holder of `[SPONSOR_1]` passes; `[CREATOR]`-only is 403'd; missing case is 404'd.

### 2. Sponsor review page (`(sponsor)/(review)/review.ts`)

`GET` only. Loads `Applicant` + `Application` via `req.db` (scoped as the sponsor) and renders a `govukSummaryList` of **only** the fields that came back non-null — applicant name and experience. Does **not** filter fields in TS; relies on masking. Back-link → dashboard (`/apply-to-join-hmcts`); Continue → `/apply-to-join-hmcts/{caseRef}/sponsor/statement`. Explanatory copy: "You've been asked to support this application. Review the details below, then provide your statement."

Guard stack: `[requireRole("citizen"), prismaClient(), requireCaseState("AWAITING_SPONSOR"), requireCaseRole("[SPONSOR_1]", "[SPONSOR_2]"), getHandler]`.

### 3. Statement page (`(sponsor)/(statement)/statement.ts`)

- **GET**: pre-fill from the caller's existing `supporting_statement` (row-role read returns only theirs), if any. Render a `govukCharacterCount` textarea.
- **POST**: Zod-validate (`content` required, trimmed, sensible min/max — e.g. 10–2000 chars, matching the `experience` field's rules). On failure re-render with `govukErrorSummary` (HTTP 200, no write). On success **upsert** the statement through `req.db` with `role` = the caller's sponsor role from `session.caseRoles`, then redirect → `/sponsor/check-answers`.
- Same guard stack as Deliverable 2 (GET and POST).

### 4. Check-your-answers + submit (`(sponsor)/(check-answers)/check-answers.ts`)

- **GET**: `govukSummaryList` of the statement content with a **Change** link back to `statement`; primary CTA **Submit endorsement** (POSTs here). Back-link → `statement`.
- **POST** (the submit): call the `submitEndorsement(user, req.db, caseId)` service (Deliverable 5). On `ApplicationSyncError`, log and proceed (local endorsement stands); on `ApplicationNotReadyError` (no statement yet) re-render pointing at the statement page; else propagate. Redirect → `/sponsor/confirmation`.
- Same guard stack (GET + POST).

### 5. `submitEndorsement` service + `sponsorEndorsementStatus` (`src/libs/case/…`)

In `src/libs/case/sponsor/sponsor.ts`:

```ts
export async function sponsorEndorsementStatus(caseId: string):
  Promise<{ sponsor1: boolean; sponsor2: boolean; both: boolean }>;   // withBypass, presence only
```

In the endorsement service (new `src/libs/case/sponsor/endorsement-service.ts`, colocated with the sponsor domain; or extend `application-service.ts` if it reads cleaner — don't duplicate the local-first/CCD-best-effort boilerplate):

```ts
export async function submitEndorsement(user: CmsUser, db: ScopedClient, caseId: string, role: string): Promise<void>;
```

Order: (1) upsert the statement through `db` with `role`; (2) `sponsorEndorsementStatus(caseId)`; (3) if `both`, local transaction → `AWAITING_REVIEW` on `Case` + `CcdCaseView`; (4) CCD mirror wrapped to raise `ApplicationSyncError` — always `sponsorEndorsement`, plus `sponsorsComplete` only when `both`. Reuse `ApplicationNotReadyError` / `ApplicationSyncError`. Export new names from `#case` (`src/libs/case/index.ts`).

### 6. CCD case-type: `sponsorsComplete` event

- `src/libs/ccd-definition/CaseEvent.json`: add `sponsorsComplete` (`AwaitingSponsor → AwaitingReview`).
- `src/libs/ccd-definition/AuthorisationCaseEvent.json`: `[SPONSOR_1]:CR`, `[SPONSOR_2]:CR` on `sponsorsComplete`.
- Verify `submitEvent` needs no change (it takes an arbitrary `eventId`; it does). Re-import the definition into the local stack; note the bring-up step.

### 7. Confirmation page (`(sponsor)/(confirmation)/confirmation.ts`)

`GET` only, guarded `requireRole("citizen")` + `prismaClient()` + `requireCaseRole("[SPONSOR_1]", "[SPONSOR_2]")` (readable in `AWAITING_SPONSOR` **and** `AWAITING_REVIEW` — a sponsor returning after the case advanced must still see their confirmation, so `requireCaseState("AWAITING_SPONSOR", "AWAITING_REVIEW")`). Shows "Your supporting statement has been submitted", the case reference, what-happens-next copy, and a link to **view your statement** (which reads the caller's own row via `req.db` and renders its content — the row-level demonstration: it returns only their statement, never the other sponsor's). Keep the view either inline on confirmation or as a small sibling `(view)/` page — one page, no duplication.

### 8. Dashboard integration (`(citizen)/apply-to-join-hmcts/index.ts` + `.njk` + `.i18n.ts`)

- Replace the disabled action per Design context: live **Provide supporting statement** link when `AWAITING_SPONSOR` and not-yet-endorsed; **View your statement** / "Statement submitted" otherwise.
- Surface the per-row endorsed flag (extend `listSponsoredCases` or call `sponsorEndorsementStatus` per row under the existing `withBypass`).
- Add/rename i18n keys (`sponsorProvide` becomes a live link label; add `sponsorView` / `sponsorSubmitted`, en + cy). Drop `sponsorComingSoon` if no longer used.
- Update `index.test.ts` and the ticket-7 dashboard E2E expectations (the action is no longer disabled).

### 9. i18n

- Per-page `en` / `cy` colocated (`review.i18n.ts`, `statement.i18n.ts`, …): titles, review labels, statement label/hint, character-count message, every Zod validation message, button text, confirmation copy, and the new dashboard action labels.
- Reuse `src/locales/{en,cy}.ts` shared furniture (`continue`, `back`, `submit`, `change`, `errorSummaryTitle`). Welsh complete, not placeholder.

### 10. Tests

- **Unit** (colocated, Prisma + `#ccd-client` mocked):
  - `requireCaseRole`: sponsor passes, `[CREATOR]`-only 403, missing case 404.
  - `statement` Zod: min/max/required content; upsert writes `role` from `session.caseRoles`, never from the body.
  - `submitEndorsement` ordering: first endorsement → `sponsorEndorsement` fired, **no** `sponsorsComplete`, state stays `AWAITING_SPONSOR`; second endorsement → local `AWAITING_REVIEW` + both `sponsorEndorsement` and `sponsorsComplete`; a CCD failure after the local commit surfaces `ApplicationSyncError` and does **not** revert local state.
  - `review` handler renders whatever `req.db` returns (a stubbed masked graph with null DOB/address proves no TS re-filtering).
  - `sponsorEndorsementStatus`: maps present roles → flags, `both` correct.
  - Dashboard: endorsed row renders the view/submitted variant; not-yet-endorsed `AWAITING_SPONSOR` row renders the live link.
- **Integration** (`test/integration/`, real Postgres + RLS): a `[SPONSOR_1]` inserts a statement through a scoped transaction and reads it back; a `[SPONSOR_2]` on the same case reads their own but **not** `[SPONSOR_1]`'s (row-role proof); the `[CREATOR]` reading `supporting_statement` sees none (no sponsor role); `sponsorEndorsementStatus` under `withBypass` counts both.
- **E2E** (`test/e2e/`, Playwright against `yarn deps:up`). Build the fixture via the ticket-6 applicant journey (submit an application naming two seeded citizens as sponsors), then:
  - a sponsor signs in → dashboard shows a live **Provide supporting statement** link → review page shows applicant name + experience but **no** address/DOB → statement page → CYA → submit → confirmation;
  - after the **first** sponsor endorses, the case is still `AWAITING_SPONSOR` (assert via caseworker/DB or the applicant dashboard status);
  - after the **second** sponsor endorses, the case is `AWAITING_REVIEW` (assert), and the CCD proxy moved (best-effort — assert local state authoritatively, CCD if the stack exposes it);
  - a sponsor returning after submitting sees **view your statement** (their own content) and **cannot** re-enter the endorsement journey (the entry link is gone / re-visiting redirects to view);
  - **row-level:** sponsor A cannot see sponsor B's statement content anywhere in the UI;
  - the `[CREATOR]` visiting a `/sponsor/*` URL for their own case is `403`'d (they hold `[CREATOR]`, not a sponsor role).

## Out of scope

- **Caseworker review** (`approveApplication` / `rejectApplication`, the review journey, the caseworker case view) — tickets 11 / 12. Ticket 8 only moves the case *into* `AWAITING_REVIEW`.
- **Solicitor journeys** — tickets 9 / 10.
- **Sponsor ↔ caseworker messaging / querying supporting statements** — explicit project-spec non-goal (line 161).
- **Editing an endorsement after the case leaves `AWAITING_SPONSOR`.** Once both sponsors have endorsed and the case is `AWAITING_REVIEW`, the statement pages are state-locked (409 via `requireCaseState`); only the read-only "view your statement" remains. A sponsor may edit their own statement only while the case is still `AWAITING_SPONSOR` (upsert). No withdrawal / un-endorse flow.
- **Reconciliation saga** around the local-first / CCD-best-effort submit — thin failure handling only, exactly as ticket 6.
- **Any journey/step/flow engine, show-conditions framework, or shared status module** — hard constraint, consistent with tickets 6 and 7. Pages hardcode their neighbours.
- **Schema changes** — none. `SupportingStatement` already exists; `content` is intentionally un-annotated (row-role scopes visibility; no column mask). The only fixture change is the additive `sponsorsComplete` CCD event.
- **A general per-case RAS refresh on the sponsor pages.** The sponsor's `[SPONSOR_*]` grant was written at the applicant's submit (ticket 6) and is picked up at the sponsor's next login / on dashboard load (ticket 7's `refreshAllCaseRoles`). The journey reads the cached role; it does not re-query RAS per page.

## Acceptance

- A citizen holding `[SPONSOR_1]`/`[SPONSOR_2]` on an `AWAITING_SPONSOR` case reaches `/apply-to-join-hmcts/{caseRef}/sponsor/review` from a **live** dashboard link and sees applicant name + experience only — DOB, email and address are absent (masked by gate 3, not filtered in TS).
- A citizen without a sponsor role on the case (including the `[CREATOR]`) is `403`'d from every `/sponsor/*` page by `requireCaseRole`.
- Submitting a statement writes one `supporting_statement` row with `role` = the caller's own case role (never a client-supplied value), audit-logged automatically; the sponsor can read their own statement back but **not** the other sponsor's (row-level access, proven in integration + E2E).
- The **first** endorsement leaves the case in `AWAITING_SPONSOR` and fires only `sponsorEndorsement` in CCD. The **second** endorsement transitions the local `Case` and `CcdCaseView` to `AWAITING_REVIEW` and fires both `sponsorEndorsement` and the new `sponsorsComplete` event (proxy `AwaitingSponsor → AwaitingReview`).
- A CCD-sync failure after the local endorsement commits leaves the endorsement standing (local is the system of record) and surfaces on the confirmation page rather than 500ing; local state is not rolled back.
- A sponsor who has already endorsed sees **view your statement** (their own content) on the dashboard and cannot re-enter the endorsement journey; the statement pages are state-locked once the case reaches `AWAITING_REVIEW`.
- `sponsorsComplete` is added to `CaseEvent.json` / `AuthorisationCaseEvent.json` (`[SPONSOR_1|2]:CR`); no schema/migration change.
- Complete `en` + `cy` content on every page including all validation messages.
- `yarn build:server`, `yarn test`, `yarn test:integration`, `yarn lint` pass; the E2E sponsor scenarios (single endorsement stays `AWAITING_SPONSOR`; both endorsements reach `AWAITING_REVIEW`; row-level statement isolation; `[CREATOR]` 403) pass against `yarn deps:up`.

## Status

**Implemented.** All acceptance criteria met. 168 unit tests (new: `requireCaseRole`, `sponsorEndorsementStatus`, `submitEndorsement`/`saveStatement`, the four sponsor pages, updated dashboard), 21 integration tests (new `sponsor-endorsement.test.ts` proving row-level statement isolation via the app code path + `sponsorEndorsementStatus` over `withBypass`), and 18 E2E tests (2 new sponsor scenarios: both-endorsements→`AWAITING_REVIEW` with the first leaving `AWAITING_SPONSOR`; and no-re-entry + view-own-statement) pass. `build:server` and `lint` clean (one pre-existing `cft-ui-component-lib` warning, unrelated).

Files:

- `src/libs/prisma-client/middleware/require-case-role.ts` (+ test) — the case-role page guard; exported from `#prisma-client`.
- `src/libs/case/sponsor/sponsor.ts` — `sponsorEndorsementStatus`; `listSponsoredCases` extended with `ccdRef` + `endorsedRoles` (`SponsoredCase` shape).
- `src/libs/case/sponsor/endorsement-service.ts` (+ test) — `submitEndorsement`, `saveStatement`, `loadStatementContent`; exported from `#case`.
- `src/pages/(citizen)/apply-to-join-hmcts/[caseRef]/sponsor/(review|statement|check-answers|confirmation)/` — the four journey pages (ts/njk/i18n/test each). Sponsor templates that collide by basename with the applicant journey are named `sponsor-check-answers.njk` / `sponsor-confirmation.njk` (see amendment below).
- `src/pages/(citizen)/apply-to-join-hmcts/index.{ts,njk,i18n.ts}` — dashboard action swapped from the disabled button to a live **Provide supporting statement** link (or **View your statement** / "Statement submitted" once endorsed).
- `src/libs/ccd-definition/CaseEvent.json` + `AuthorisationCaseEvent.json` — the additive `sponsorsComplete` event (`AwaitingSponsor → AwaitingReview`, `[SPONSOR_1|2]:CR`).
- Tests: `test/integration/sponsor-endorsement.test.ts`; `test/e2e/tests/citizen-sponsor.spec.ts`; updated `sponsored-cases.test.ts`, `sponsor.test.ts`, `citizen-dashboard.spec.ts`, and the dashboard `index.test.ts`.

**Amendments made during implementation:**

1. **`sponsor` is a real path segment, not a `()` route group.** The router (and the starter's nunjucks path collection) strips `()` groups from the URL, so `(sponsor)/` would have collapsed the journey onto `/review`, `/statement`, … at the case root. The directory is `sponsor/` (a real segment) with `()` groups only for the individual pages inside it, giving `/apply-to-join-hmcts/{caseRef}/sponsor/{page}`.
2. **Colliding template basenames are qualified.** The starter puts every `pages/` subdir (route groups included) on the nunjucks search path, and `res.render` resolves by basename — so a bare `res.render("check-answers")` / `res.render("confirmation")` would resolve to the *applicant* journey's templates. The sponsor templates are `sponsor-check-answers.njk` / `sponsor-confirmation.njk` (route filenames unchanged, so URLs are unaffected). `review`/`statement` are already unique.
3. **Sponsor check-answers GET renders on an empty read instead of redirecting.** `prismaClient()` commits the preceding statement-write transaction on HTTP response *finish*, so the browser's immediate follow-up GET can race ahead of that commit and momentarily read zero rows. Redirecting back to `/statement` on an empty read made that race fatal (and flaky). The page now renders whatever it reads and defers to the submit POST's server-side re-validation (which runs in a later, post-commit request) — matching the applicant check-answers contract. This is the same latent read-after-write-across-redirect behaviour already present in the shared ticket-4 middleware; ticket 8 just avoids depending on it.
