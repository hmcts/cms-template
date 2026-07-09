# Ticket 7 — Citizen dashboard

Builds the citizen's post-submission home. Ticket 6 took a citizen from *no case* through *DRAFT* to a one-off **confirmation** page on submit; it explicitly deferred everything a citizen sees *after* that. Ticket 7 adds the landing page a returning citizen lands on once their application is submitted: their own case's status, and the list of other applications they've been asked to sponsor.

Per the project spec (§ "User journey overview → Citizen"), a logged-in citizen falls into one of three states:

1. **No case** → start a new application.
2. **A case with an incomplete (DRAFT) application** → resume where they left off.
3. **A case with a submitted application** → a dashboard showing their case status, plus any applications they've been asked to vouch for.

Ticket 6 owns states 1 and 2 (the `(start)` page already start-or-resumes). Ticket 7 owns state 3 and makes the citizen landing route the single place that triages between the three.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ "User journey overview → Citizen", § "Roles → Case Roles", Tickets line 145), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model; `[SPONSOR_1|2]` read grants), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (RLS / masking behind the reads), [`../ticket-3/SPECIFICATION.md`](../ticket-3/SPECIFICATION.md) (`requireRole`, holding-page redirect from `/oauth2-callback`), [`../ticket-5/SPECIFICATION.md`](../ticket-5/SPECIFICATION.md) (`resolveRolesForCase`, the session `caseRoles` cache keyed by CCD id), [`../ticket-6/SPECIFICATION.md`](../ticket-6/SPECIFICATION.md) (`(start)/start.ts`, `findDraftCaseForCitizen`, the `#case` lib and its `withBypass` helpers, `Applicant.userId`). Code to build on: `src/pages/(citizen)/apply-to-join-hmcts/(start)/start.ts` (the start-or-resume entry this now sits behind), `src/libs/case/` (`#case` — `findDraftCaseForCitizen`, `listApprovedDevelopers`, the `withBypass` read pattern), `src/libs/ccd-client/refresh-roles.ts` (populates `session.caseRoles`), `src/pages/(caseworker)/caseworker.ts` / `.njk` (the holding-page shape this replaces the citizen equivalent of).

## Goal

After this ticket, a citizen signed in against the IDAM simulator landing on `/apply-to-join-hmcts`:

- With **no case** is redirected straight into the ticket-6 start flow (`/apply-to-join-hmcts/start`).
- With a **DRAFT** case is redirected into the ticket-6 resume flow (`/apply-to-join-hmcts/start`, which renders its resume panel).
- With a **submitted** case (`AWAITING_SPONSOR`, `AWAITING_REVIEW`, `APPROVED`, `REJECTED`) sees a **dashboard**:
  - a status panel for their own application — case reference and a plain-English status derived from `Case.state`, with a link to view their case (their own `check-answers`-style read, or the confirmation page for `AWAITING_SPONSOR` — see Deliverable 3);
  - a **"Applications you've been asked to sponsor"** list: one row per case where the citizen holds `[SPONSOR_1]` or `[SPONSOR_2]`, showing the applicant's name and the application's status. Each row's **Provide supporting statement** action is rendered **disabled** ("Available soon") because the sponsor endorsement journey it launches is ticket 8.

`/oauth2-callback` lands citizens on this route instead of `/apply-to-join-hmcts/start`. The dashboard ships full English + Welsh content and mounts `requireRole("citizen")`.

## Design context

**The citizen landing route becomes the single triage point — no new state machine.** Today `/oauth2-callback` sends citizens to `/apply-to-join-hmcts/start`, and `(start)/start.ts` handles no-case (start) and DRAFT (resume). Ticket 7 introduces `/apply-to-join-hmcts` (the index of that folder) as the citizen home. Its GET does one lookup — the citizen's own case — and branches:

- no case **or** `DRAFT` → `res.redirect(302, "/apply-to-join-hmcts/start")` (ticket-6 flow, untouched: start page decides start-vs-resume from the same lookup);
- any submitted state → render the dashboard.

This keeps the three-way branch the project spec describes in **one** place and leaves `start.ts` exactly as ticket 6 built it. It is a single `if/redirect`, not a step engine or a route table — the same "hardcoded, obvious from reading the one file" convention ticket 6 established. `/oauth2-callback`'s `HOLDING_PAGE.citizen` changes from `/apply-to-join-hmcts/start` to `/apply-to-join-hmcts`.

> `/apply-to-join-hmcts` is the folder index. The router maps a named file to its path segment (`x/x.ts` → `/x/x`) and strips `()` route groups, so the index lives at `src/pages/(citizen)/apply-to-join-hmcts/index.ts` → `/apply-to-join-hmcts`, mirroring how `[caseRef]/(confirmation)/confirmation.ts` resolves. Confirm the exact index-file convention against the router (`(start)/start.ts` resolves to `/apply-to-join-hmcts/start`) during implementation and match it.

**The citizen's own case is found by `uid`, not by a case id in hand — reuse the ticket-6 bypass pattern.** `findDraftCaseForCitizen(uid)` already reads `Applicant` by `userId` under `withBypass` and returns the reference of a *DRAFT* case. The dashboard needs the same lookup **without the `state = DRAFT` filter**, returning `{ reference, state }`. Add a sibling `findCaseForCitizen(uid)` in `src/libs/case/case-service.ts` (or generalise the existing helper — see Deliverable 4). This is a cross-case "any of my cases" read that per-case RLS can't serve without a case id, so `withBypass` is correct and consistent with the two existing bypass sites; it returns only the reference and state.

**The vouch-for list derives from `session.caseRoles`, the authoritative RAS-backed grant map — refreshed on dashboard load, then joined to local cases under `withBypass`.** `session.caseRoles` (`Record<ccdId, string[]>`) carries every case-role grant the citizen holds, including their sponsor grants. It is populated at login by `refreshAllCaseRoles(req)` (ticket 5) and thereafter read from the session by `prismaClient()` — *no RAS call per request*, which is ticket 5's central performance contract. But that means a login-time snapshot goes stale: **a citizen granted `[SPONSOR_1]` while already signed in wouldn't see the new vouch row until their next login** (ticket 5 accepted this — "the affected sponsor picks the new role up on their next login"). The dashboard is exactly the surface where that staleness is user-visible, so ticket 7 **re-calls the existing `refreshAllCaseRoles(req)` once at the top of the dashboard GET** before reading the cache. This is deliberately *not* a per-request refresh (the thing ticket 5 removed) — it's one RAS query per dashboard view, an occasional landing page, refreshing the whole grant map from source. No new helper is added; `refreshAllCaseRoles` already exists and is exported from `#ccd-client`.

The dashboard then filters the (now-fresh) `session.caseRoles` to the ccd ids whose role array contains `[SPONSOR_1]` or `[SPONSOR_2]`, and reads the corresponding local cases (matched on `CcdCaseView.ccdRef`) for the applicant name and state. That join is a cross-case aggregate — the sponsor doesn't hold `[CREATOR]` and has no local case id in hand — so it runs under `withBypass`, exactly like `listApprovedDevelopers`. The read returns only what `[SPONSOR_1|2]` are already permitted to see (applicant first/last name + case reference + state), so the bypass exposes nothing beyond gate 3's grant.

> Why not a scoped `[SPONSOR_1|2]` read per case instead of `withBypass`? Because resolving `ccdId → local Case.id` is itself cross-case (the sponsor can't `SELECT` a `ccd_case_view` row without already being scoped to that case's id), the same chicken-and-egg ticket 6 resolved with a bypass lookup. A small, reviewable bypass that returns only sponsor-visible columns is the honest expression of "list all cases I sponsor". Keep it in `#case` next to `resolveSponsorNames`/`listApprovedDevelopers`.

**The sponsor action is present-but-disabled, not a live link.** The endorsement journey (`sponsorEndorsement` event, `AWAITING_SPONSOR` supporting statements) is ticket 8 and does not exist yet. Rendering a live link would 404. Ticket 7 therefore renders each vouch row with the applicant name and status but a **disabled** CTA labelled "Available soon" (`en`/`cy`), so the dashboard is complete and truthful now and ticket 8 only has to swap the disabled control for a link. No throwaway route, no dead link.

**No schema change.** Everything the dashboard reads already exists: `Case.state`/`reference`, `Applicant.firstName`/`lastName`/`userId`, `CcdCaseView.ccdRef`, and `session.caseRoles`. Ticket 6 added `Applicant.userId`; ticket 7 only reads it.

**Status labels are a presentation-layer map, owned by the dashboard.** `Case.state` (`AWAITING_SPONSOR` etc.) maps to citizen-facing English/Welsh strings ("Waiting for your sponsors", "Under review", "Approved", "Not successful"). This is a small `Record<CaseState, …>` colocated in the dashboard i18n — not a shared status module, not persisted. `DRAFT` never reaches the dashboard (it redirects to start), so the map covers only the four submitted states.

## Deliverables

### 1. Citizen dashboard route + triage (`(citizen)/apply-to-join-hmcts/index.ts`)

The citizen home. `GET` only (no writes):

1. Resolve the citizen's own case via `findCaseForCitizen(req.user.uid)` → `{ reference, state } | undefined`.
2. **Triage**:
   - `undefined` or `state === "DRAFT"` → `res.redirect(302, "/apply-to-join-hmcts/start")`.
   - otherwise → refresh the case-role cache (step 3), build the dashboard view model (Deliverables 2–3), and render.
3. **Refresh case roles**: before reading the vouch list, `await refreshAllCaseRoles(req)` (from `#ccd-client`) so `session.caseRoles` reflects grants made since login — a sponsor added while the citizen was already signed in appears immediately. This is one RAS query per dashboard view, not per request; do it only on the render branch (not before a redirect). On failure, log and fall back to the existing (possibly stale) cache rather than 500 — the dashboard still renders the citizen's own status.

Guard stack: `export const GET = [requireRole("citizen"), handler]`. No `prismaClient()` / `requireCaseState` — the route carries no `:caseRef`, so (like `(start)/start.ts`) it uses the `#case` `withBypass` helpers directly rather than a request-scoped `req.db`.

`/oauth2-callback`'s `HOLDING_PAGE.citizen` is updated to `/apply-to-join-hmcts`. Verify no other redirect still hard-points citizens at `/apply-to-join-hmcts/start` except `start.ts`'s own resume link and the triage redirect above.

### 2. Own-application status panel

Reads the case resolved in Deliverable 1:

- **Reference**: `Case.reference`.
- **Status**: `Case.state` mapped through the citizen-facing label table (Deliverable 6) — e.g. `AWAITING_SPONSOR` → "Waiting for your sponsors to respond", `AWAITING_REVIEW` → "Under review by a caseworker", `APPROVED` → "Approved", `REJECTED` → "Not successful".
- **View link**: a link to the citizen's own case view. For `AWAITING_SPONSOR` this is the existing confirmation page (`/apply-to-join-hmcts/{reference}/confirmation`, already readable in that state per ticket 6). For later states there is no dedicated citizen read-only case view yet; render the status inline and **omit the view link** rather than build a new page (a full citizen case-view is out of scope — note it). Keep this decision in one conditional; don't invent a page ticket 7 doesn't own.

Rendered with `govukPanel` or a simple status card + `govukSummaryList`; match the GOV.UK patterns already used on `check-answers.njk` / `confirmation.njk`.

### 3. "Applications you've been asked to sponsor" list

- Read `session.caseRoles` (`Record<ccdId, string[]>`, refreshed in Deliverable 1 step 3); select ccd ids whose array includes `[SPONSOR_1]` or `[SPONSOR_2]`.
- If none, render an empty state ("You have not been asked to sponsor any applications", `en`/`cy`) and stop.
- Otherwise call the new `#case` helper `listSponsoredCases(ccdIds)` (Deliverable 4) → `{ reference, applicantName, state }[]`, and render a `govukTable` (or summary-card list): applicant name, status (via the same label map), and a **disabled** "Provide supporting statement" action labelled "Available soon".
- The list is ordered by applicant name for determinism (no timestamp available without extra reads; keep it simple).

The disabled action is a non-interactive element (e.g. a `govuk-button--disabled` with `aria-disabled="true"`, or plain text) — **not** an `<a>` to a non-existent route. Ticket 8 replaces it with a link into the endorsement journey.

### 4. `#case` helpers

In `src/libs/case/case-service.ts`:

```ts
// Any case belonging to this citizen, regardless of state (dashboard triage).
// Cross-case read → withBypass; returns only reference + state.
export async function findCaseForCitizen(uid: string | undefined):
  Promise<{ reference: string; state: CaseState } | undefined>;
```

Consider refactoring `findDraftCaseForCitizen` to call `findCaseForCitizen` and filter `state === "DRAFT"`, or leave it as-is if that reads cleaner — either is fine, but don't duplicate the bypass boilerplate.

In `src/libs/case/sponsor/sponsor.ts` (next to `listApprovedDevelopers` / `resolveSponsorNames`):

```ts
export interface SponsoredCase {
  reference: string;
  applicantName: string;
  state: CaseState;
}

// Local cases the citizen sponsors, matched from the session caseRoles ccd ids.
// Cross-case aggregate (no local case id in hand) → withBypass; returns only
// the applicant name + reference + state that [SPONSOR_1|2] may already read.
export async function listSponsoredCases(ccdIds: string[]): Promise<SponsoredCase[]>;
```

`listSponsoredCases` reads `CcdCaseView` where `ccdRef in ccdIds`, joins to `Case` (state, reference) and `Applicant` (first/last name), and maps to the return shape. Skip any ccd id with no matching local case (defensive: a grant could exist for a case not mirrored locally). Export both from `src/libs/case/index.ts`.

### 5. Wiring / redirect update

- `src/pages/(shared)/(oauth2-callback)/oauth2-callback.ts`: `HOLDING_PAGE.citizen` → `/apply-to-join-hmcts`.
- Confirm `(start)/start.ts` is unchanged (still start-or-resume for no-case/DRAFT); the dashboard redirects *into* it, never the reverse for submitted cases.
- `src/pages/index.njk` "Start now" already points at `/apply-to-join-hmcts/start` (ticket 6) — leave it; an anonymous visitor still hits the start entry, and a signed-in citizen reaching `/apply-to-join-hmcts` gets triaged. (If the index CTA should route signed-in citizens to the dashboard, that's a follow-up, not this ticket.)

### 6. i18n

- Per-page `en` / `cy` colocated in `index.i18n.ts` (matches the `start.ts` / `confirmation.ts` convention): page title, own-status-panel labels, the `CaseState → label` map (both languages), the vouch-list heading, empty-state copy, applicant/status/action column headings, and the disabled action label ("Available soon" / Welsh).
- Reuse shared globals in `src/locales/{en,cy}.ts` for furniture already there; add a journey-shared key only if used on 3+ pages.
- Welsh complete, not placeholder.

### 7. Tests

- **Unit** (`index.test.ts` colocated; `#case` and `refreshAllCaseRoles` mocked): triage — no case → redirect to `/start`; `DRAFT` → redirect to `/start`; each submitted state → renders dashboard with the right status label. `refreshAllCaseRoles` is called on the render branch and **not** before a redirect; a refresh that throws still renders (falls back to the cached `session.caseRoles`). Vouch list: `session.caseRoles` filtered to `[SPONSOR_1|2]` only (a `[CREATOR]`-only entry is excluded); empty state when no sponsor grants.
- **Unit** (`case-service.test.ts` / `sponsor.test.ts`, `withBypass` mocked): `findCaseForCitizen` returns reference+state for the citizen's case and `undefined` for none; `listSponsoredCases` maps ccd ids → cases, skips ccd ids with no local match, returns applicant name + state.
- **Integration** (`test/integration/`, real Postgres + RLS): `listSponsoredCases` under `withBypass` returns the sponsored cases' applicant names; a citizen who sponsors case B but not case C sees only B.
- **E2E** (`test/e2e/`, Playwright against the local stack). Reuse the ticket-6 journey to create the submitted-case fixture, or seed via the test harness:
  - a citizen who has submitted an application signs in → lands on `/apply-to-join-hmcts` → sees their status panel with the correct label;
  - a citizen who is a sponsor at login sees the vouch-for row with the applicant name and a disabled ("Available soon") action that links nowhere;
  - a citizen with no case is redirected to the start page; a citizen mid-DRAFT is redirected to resume;
  - **mid-session sponsor grant (the refresh path):** a citizen is signed in and on the dashboard with *no* vouch rows (empty state); a `[SPONSOR_1]` grant is then created for them on another case *without re-login* (drive the ticket-6 applicant journey to submit-with-this-citizen-as-sponsor against the live stack, or call `assignCaseRole(uid, ccdId, "[SPONSOR_1]")` via the harness); the citizen reloads `/apply-to-join-hmcts` and the new case now appears in the vouch list. This is the scenario `refreshAllCaseRoles`-on-load exists for — it must be an assertion, not just covered by the unit mock. Assert the row was absent before the grant and present after the reload, with no intervening logout/login.

## Out of scope

- **Sponsor endorsement journey** — providing supporting statements, the `sponsorEndorsement` event, `AWAITING_SPONSOR → AWAITING_REVIEW`, and the live link the disabled action becomes — ticket 8.
- **A dedicated citizen read-only case view** for submitted cases (a full "view my submitted application" page). The dashboard shows status inline and links to the existing confirmation page for `AWAITING_SPONSOR` only; a richer citizen case view is a later ticket if needed.
- **Solicitor / caseworker dashboards and case lists** — tickets 10 / 11.
- **Multiple applications per citizen.** The service assumes one application per citizen (ticket 6's start-or-resume already enforces a single DRAFT). The dashboard reads a single own-case via `findCaseForCitizen`; if a citizen could ever hold more than one, that's a separate design change.
- **Any journey/step/flow engine, status persistence, or a shared status module** — the status label map is a presentation-layer `Record`, colocated in i18n. Hard constraint, consistent with ticket 6.
- **Per-request RAS refresh** — the dashboard refreshes `session.caseRoles` once per dashboard *view* (Deliverable 1 step 3), not on every request; `prismaClient()` continues to read the cache without calling RAS, preserving ticket 5's per-request contract.
- **Schema changes** — none; the dashboard is read-only over existing models.

## Acceptance

- A signed-in citizen with **no case** visiting `/apply-to-join-hmcts` is redirected `302 → /apply-to-join-hmcts/start` and sees the start page.
- A citizen with a **DRAFT** case is redirected `302 → /apply-to-join-hmcts/start` and sees the resume panel (ticket-6 behaviour, unchanged).
- A citizen with a **submitted** case (`AWAITING_SPONSOR` / `AWAITING_REVIEW` / `APPROVED` / `REJECTED`) sees the dashboard: their case reference, the correct citizen-facing status label, and (for `AWAITING_SPONSOR`) a link to their confirmation page.
- A citizen holding `[SPONSOR_1]` or `[SPONSOR_2]` on other cases sees those cases listed with the applicant's name and status; the "Provide supporting statement" action is rendered **disabled** and links nowhere.
- A citizen with no sponsor grants sees the empty state for the vouch list.
- `/oauth2-callback` lands citizens on `/apply-to-join-hmcts`; the triage happens there, not in `start.ts`.
- The dashboard refreshes `session.caseRoles` from RAS once per view (via the existing `refreshAllCaseRoles`), so a sponsor grant made after the citizen logged in shows without re-login; a RAS failure falls back to the cached grants rather than erroring. It makes **no schema change**; cross-case reads go through the `#case` `withBypass` helpers only.
- Complete `en` + `cy` content, including the status label map and the disabled-action label.
- `yarn build:server`, `yarn test`, `yarn test:integration`, `yarn lint` pass; the E2E dashboard scenarios (submitted-case status, sponsor list, no-case and DRAFT redirects, and the mid-session sponsor-grant refresh) pass against `yarn deps:up`. The refresh scenario asserts a newly-granted sponsor case appears on dashboard reload with no re-login.

## Status

**Implemented.** All acceptance criteria met; 149 unit tests (7 new dashboard-handler cases + updated `case-service`/`sponsor` coverage), 17 integration tests (2 new `listSponsoredCases` cases), and 15 E2E tests (4 new citizen-dashboard scenarios incl. the mid-session sponsor-grant refresh) pass. `build:server` and `lint` clean (one pre-existing `cft-ui-component-lib` warning unrelated to this ticket).

Files:

- `src/pages/(citizen)/apply-to-join-hmcts/index.ts` — the `/apply-to-join-hmcts` dashboard route + triage (GET only, `requireRole("citizen")`). Renders the **folder-qualified** view name `apply-to-join-hmcts/index` (see amendment below).
- `src/pages/(citizen)/apply-to-join-hmcts/index.njk` + `index.i18n.ts` — dashboard view and en/cy content (incl. the `CaseState → label` map).
- `src/libs/case/case-service.ts` — `findCaseForCitizen(uid)`; `findDraftCaseForCitizen` refactored to a thin wrapper over it.
- `src/libs/case/sponsor/sponsor.ts` — `listSponsoredCases(ccdIds)` + `SponsoredCase`; both exported from `#case`.
- `src/pages/(shared)/(oauth2-callback)/oauth2-callback.ts` — `HOLDING_PAGE.citizen` → `/apply-to-join-hmcts`.
- Tests: `index.test.ts`, updated `case-service.test.ts` / `sponsor.test.ts`, `test/integration/sponsored-cases.test.ts`, `test/e2e/tests/citizen-dashboard.spec.ts`.

**Amendment made during implementation:** the template is `index.njk` (matching the `index.ts` route file), but the handler renders it by the **folder-qualified** name `res.render("apply-to-join-hmcts/index", …)` — a bare `res.render("index")` resolves to the site-root `pages/index.njk` instead. The `@hmcts-cft/express-govuk-starter` nunjucks setup puts every `pages/` directory on the search path with the root first (`()` groups stripped from the URL but kept as view-path entries), so `"index"` alone is ambiguous and matches the root first. Qualifying with the route-group-stripped folder path (`apply-to-join-hmcts/index`) disambiguates it. Any nested `index`-routed page that renders its own template must qualify the view name the same way.

**Local-stack note (not a code change to cms-template):** two devcontainer/stack prerequisites surfaced running the E2E live — (1) an `/etc/hosts` alias `127.0.0.1 idam-simulator` (openid-client validates the discovered issuer, so the host app/browser must resolve the simulator's advertised hostname); added idempotently to `.devcontainer/post-start.sh`. (2) CCD data-store's own IDAM system user (`data.store.idam.system.user@gmail.com`) must be seeded in the simulator for `createCase` to authenticate — the existing citizen-application E2E has the same dependency; today it's seeded ad hoc (the ccd-client integration test seeds it in `beforeAll`). Folding this seed into the stack bring-up is a pre-existing gap, out of scope for ticket 7.
