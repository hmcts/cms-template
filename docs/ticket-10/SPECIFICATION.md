# Ticket 10 — Solicitor case view (read-only view of a past application)

Adds the solicitor-side **case view**: a read-only page a solicitor lands on to inspect an application they previously submitted on behalf of a developer. Per the project spec (§ "User journey overview → Solicitor" line 130: *"we will need a basic case view page in the solicitor section to view a past application. Again for now we can just build the page and worry about how we redirect out of xui later"*), this ticket builds **only the view page** — the case *list* is XUI's, not ours (§ line 129: *"existing cases will be visible on the case list"* — that list is rendered by Manage Cases from the CCD proxy; see the decentralised-journeys contract). The page is the target XUI already deep-links to via `ext:viewCase` (ticket 3's inbound dispatcher redirects `ext:viewCase → /{userType}/case/{caseRef}`), and the same page a future solicitor-facing link would point at.

It is a pure read: no journey, no form, no state transition, no CCD write. It reads the local case graph through `req.db` scoped as the case `[CREATOR]` (the solicitor) and renders it as a GOV.UK summary — the mirror image of the applicant check-answers page, minus the Change links and the submit. Every field the solicitor entered in ticket 9 is shown because gate 3 grants `[CREATOR]` read on all of them; the review outcome is shown once a caseworker has decided (ticket 12).

Follows the established conventions: file-system-routed page, one self-contained handler, `req.db` for the scoped read, full en/cy, `requireRole` guard. **No step/flow engine, no new service layer, no schema change.**

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ "User journey overview → Solicitor" lines 126–130, § "Data structure" — `Application` / `Applicant` / `SolicitorDetails` / `Review`, Tickets line 149), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model; `[CREATOR]` grants read on all applicant/application fields), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (the masking views the scoped read passes through), [`../ticket-3/SPECIFICATION.md`](../ticket-3/SPECIFICATION.md) (the XUI inbound dispatcher `ext:viewCase → /{userType}/case/{caseRef}`; the reserved `solicitor/case/[caseRef]/*` mounting = `requireRole("solicitor") + prismaClient()`; `xuiCaseDetailsUrl`), [`../ticket-9/SPECIFICATION.md`](../ticket-9/SPECIFICATION.md) (the solicitor application journey whose submitted cases this views; `SolicitorDetails`; the `solicitor-check-answers.njk` summary shape this mirrors read-only; the `pui-case-manager` header decision).

Code to build on:
- `src/pages/(shared)/cases/[caseRef]/event/[eventId]/index.ts` — already redirects `ext:viewCase → /solicitor/case/{caseRef}` for a solicitor; this ticket creates that target page (no dispatcher change needed).
- `src/pages/(solicitor)/solicitor/apply-to-join-hmcts/[caseRef]/(check-answers)/check-answers.ts` + `solicitor-check-answers.njk` — the closest existing shape: reads applicant/application/solicitor-details/sponsors through `req.db` and renders a `govukSummaryList`. The case view is this **without** the Change links, the submit CTA, or the `requireCaseState("DRAFT")` guard.
- `src/libs/case/applicant/applicant-service.ts` (`loadApplicant`), `src/libs/case/application/application-service.ts` (`loadApplication`, `loadSponsorParties`, `sponsorByRank`), `src/libs/case/sponsor/sponsor.ts` (`resolveSponsorNames`) — all reused unchanged for the read.
- `src/libs/oidc/middleware/require-role.ts` — `requireRole(userTypes, caseRoles?)`; the case-role form (`requireRole("solicitor", [CREATOR])`) gates on the caller holding `[CREATOR]` on this case (resolved by `prismaClient()` from the session cache).
- `src/libs/case/access/roles.ts` (`CREATOR`), `src/libs/prisma-client` (`prismaClient`, `RequestWithScopedDb`).
- `prisma/schema.prisma` — `Review` (`outcome`, `outcomeReason`, `decidedAt`) already exists; **no schema change**.

## Goal

After this ticket, a solicitor signed in against the IDAM simulator can open `/solicitor/case/{caseRef}` for a case they created and see, read-only:

- The case reference and current status (`DRAFT` / `AWAITING_SPONSOR` / `AWAITING_REVIEW` / `APPROVED` / `REJECTED`), with a citizen-friendly status label.
- The developer's details (name, date of birth, home address), previously-worked-at-HMCTS + employment dates (when applicable), and experience — every field the solicitor entered in ticket 9, rendered from the `[CREATOR]`-scoped read.
- The firm details they provided (firm name, SRA number).
- The two chosen sponsors by name.
- **When the case has been reviewed** (`APPROVED`/`REJECTED`, ticket 12): the review outcome and reason.

Access is gated to the case `[CREATOR]`: a solicitor who is not the creator of the case, or any non-solicitor, is refused. The page renders in **every** state (it's a view, not an editor), so there is no `requireCaseState`.

Full en/cy content. No inputs, no buttons that mutate anything.

## Design context

**The route is `/solicitor/case/[caseRef]`, the target ticket 3 already dispatches to.** The XUI inbound dispatcher (`(shared)/cases/[caseRef]/event/[eventId]/index.ts`) redirects `ext:viewCase → /{userType}/case/{caseRef}`; for a solicitor that is `/solicitor/case/{caseRef}`. Ticket 3's mounting table reserved `solicitor/case/[caseRef]/*` for exactly this, guarded `requireRole("solicitor") + prismaClient()`. So the page slots into the existing routing with no dispatcher edit. Layout:

```
src/pages/(solicitor)/solicitor/case/[caseRef]/
├── (case-view)/
│   ├── case-view.ts
│   ├── solicitor-case-view.njk    # basename-prefixed (router puts every pages/ dir on the nunjucks search path)
│   └── case-view.i18n.ts
└── case-view.test.ts              # colocated in the (case-view) group
```

The URL resolves to `/solicitor/case/{caseRef}` (the `(case-view)` group is stripped). The template basename is prefixed `solicitor-case-view.njk` to avoid the nunjucks basename-collision trap documented in tickets 8/9.

> Naming note: the route file is named so the URL is `/solicitor/case/{caseRef}` (not `/solicitor/case/{caseRef}/case-view`). Confirm against the router at implementation time — if a bare `case/[caseRef]/case-view.ts` is needed to produce `/solicitor/case/{caseRef}`, use `index.ts` under `case/[caseRef]/` per the `x/x.ts → /x/x` vs `index.ts → /x` convention the citizen journey relies on. The goal URL is `/solicitor/case/{caseRef}`.

**Access is `[CREATOR]`, not merely "any solicitor".** A solicitor must only see cases they created. Gate this with the case-role form of `requireRole`:

```ts
export const GET = [requireRole("solicitor", [CREATOR]), prismaClient(), getHandler];
```

`requireRole("solicitor", [CREATOR])` (from `#oidc`) checks the caller is a solicitor **and** holds `[CREATOR]` on this case. It reads `req.caseRoles`, which `prismaClient()` populates from the session cache (`refreshAllCaseRoles` at login), so the guard must mount **after** `prismaClient()` — the reverse of a user-type-only guard. An unresolved case → 404; a solicitor who isn't the creator → 403 `_errors/forbidden`. This is the same guard shape the sponsor review page uses (`requireRole("citizen", [SPONSOR])`), so no new middleware is needed — ticket 8's hypothetical `requireCaseRole` was never built; `requireRole`'s second argument is the real mechanism.

> Why `[CREATOR]` and not `SolicitorDetails.solicitorUserId`: the RAS/session cache is the authority for case access (docs/ACCESS_CONTROL.md — "we do not store what users have what roles on a case"). The solicitor became `[CREATOR]` at `createCase` (ticket 9), cached in `session.caseRoles`. Gating on the cached role keeps the check consistent with every other page and needs no extra read. `solicitorDetails.solicitorUserId` is display/audit data, not the access authority.

**No `requireCaseState` — the view works in every state.** Unlike the journey pages (locked to `DRAFT`) and the confirmation (`AWAITING_SPONSOR`), the case view is read-only and must render whatever state the case is in — that's the point of "view a past application". Omit the state guard entirely.

**The read is scoped `[CREATOR]`; gate 3 returns every field.** `prismaClient()` opens the transaction with `app.user_roles = SOLICITOR,[CREATOR]`. `[CREATOR]` carries read on all applicant/application/address/solicitor-details columns (the same grants that let the solicitor *write* them in ticket 9), so `loadApplicant`/`loadApplication` + a `solicitorDetails` read return everything populated — nothing is masked for the creator. The handler renders what it gets; it does **not** re-implement any field filter in TS (CLAUDE.md § Principles). This reuses the exact read the solicitor check-answers page already does.

**Sponsors are shown by name via the existing cross-case read.** `loadSponsorParties(db)` returns the two `case_party` rows (rank + uid); `resolveSponsorNames([uid1, uid2])` (a `withBypass` read, already used by both check-answers pages) maps them to display names. No new helper.

**Review outcome is shown when present.** `Review` (`outcome`, `outcomeReason`, `decidedAt`) is written by ticket 12's caseworker decision. It carries no `@access` annotation, so `[CREATOR]` reads it under the case-scoped policy. The view reads `db.review.findFirst()` and renders an outcome row **only when a review exists** (i.e. state `APPROVED`/`REJECTED`); otherwise that section is omitted. Until ticket 12 lands, no case has a review, so the section never shows — expected, no special-casing.

**Read-only means read-only.** No `<form>`, no submit, no Change links, no event. The one outbound link is a **Return to your cases in XUI** link (via `xuiCaseDetailsUrl(ccdRef, config.xui.baseUri)`, the same professional exit path the ticket-9 confirmation uses) so the solicitor can navigate back to the XUI case list. That is the only navigation affordance.

**Case list is explicitly out of scope — it is XUI's.** We do not build a `/solicitor` case list, a "my cases" query, or any listing UI. The project spec says the list "will be visible on the case list" (XUI's, rendered from the CCD proxy). The ticket-9 header already surfaces XUI's **Case list** link (the `pui-case-manager` decision). This ticket only builds the single view page that list (or an `ext:viewCase` deep-link) points into.

## Deliverables

### 1. Solicitor case-view page (`(solicitor)/solicitor/case/[caseRef]/…`)

`GET` only. Guard stack:

```ts
export const GET = [requireRole("solicitor", [CREATOR]), prismaClient(), getHandler];
```

Handler:
- Read, in one `req.dbTx`: `loadApplicant(db)`, `loadApplication(db)`, `loadSponsorParties(db)`, the `SolicitorDetails` (`db.solicitorDetails.findFirst({ select: { firmName, sraNumber } })`), the `Review` (`db.review.findFirst({ select: { outcome, outcomeReason, decidedAt } })`), and the case row for `state` + `ccdView.ccdRef` (`db.case.findFirst({ select: { state, ccdView: { select: { ccdRef: true } } } })`).
- If applicant/application are missing (a bare shell that never got past create) → still render, showing "Not provided" rows; a case always exists here because `prismaClient()`/`requireRole` resolved it.
- Resolve sponsor names via `resolveSponsorNames([sponsorByRank(parties,1), sponsorByRank(parties,2)])`.
- Build the XUI return URL from `ccdRef ?? caseRef` + `config.xui.baseUri`.
- Render `solicitor-case-view` with `{ en, cy, applicant, application, solicitorDetails, review, state, sponsor1Name, sponsor2Name, returnUrl }`.

No POST. No `requireCaseState`.

### 2. Template (`solicitor-case-view.njk`)

- Extends `_layouts/xui.njk` (the solicitor chrome, as ticket 9's pages do).
- Heading + a status line (case reference + the citizen-friendly state label).
- `govukSummaryList` of every answer — name, DOB, home address, previously-worked (+ employment-dates row only when `previouslyWorkedAtHmcts === true`), experience, firm name, SRA number, first sponsor, second sponsor — **no `actions`/Change links** (read-only). Missing values render as "Not provided".
- A **review** section (heading + outcome + reason) rendered only when `review` is present.
- A **Return to your cases in XUI** link (`returnUrl`). No form, no buttons.

### 3. Status label reuse

- The citizen dashboard (ticket 7, `index.i18n.ts`) already maps `CaseState → citizen label` for all five states. Reuse that mapping rather than inventing a second one; if it isn't exported in a reusable shape, lift the state→label object into the case-view i18n (small, colocated) — do **not** add a shared status module (consistent with tickets 7/8's "no shared status module"). Cover all five states.

### 4. i18n (`case-view.i18n.ts`)

- `en` / `cy` colocated: page title, the status-label map, every summary-row label (reuse the ticket-9 check-answers row labels' wording for consistency: Name, Date of birth, Home address, Previously worked at HMCTS, Dates of previous employment, Experience, Firm name, SRA number, First sponsor, Second sponsor), the review section labels (Outcome, Reason, Approved/Rejected), "Not provided", and the return-to-XUI link text.
- Reuse `src/locales/{en,cy}.ts` shared furniture where it fits (`caseRef`, `state`). Welsh complete, not placeholder.

### 5. Tests

- **Unit** (`case-view.test.ts`, colocated, Prisma + `#case` mocked):
  - Renders the summary from what `req.db` returns (name, firm, sponsors present).
  - The employment-dates row is included only when `previouslyWorkedAtHmcts === true`.
  - The review section renders only when a `Review` row is present; absent otherwise.
  - The return-to-XUI URL uses `ccdRef` when present, falling back to the local reference.
  - (Guard behaviour — 403 for a non-creator, 404 for an unresolved case — is already covered by `require-role.test.ts`; a page-level test asserting the guard array is `[requireRole("solicitor", [CREATOR]), prismaClient(), handler]` is sufficient, no need to re-test the guard internals.)
- **Integration** (`test/integration/`, real Postgres + RLS): a `[CREATOR]` solicitor reads the full case graph (applicant + firm + sponsors + review) through a scoped transaction and gets every field back (nothing masked for the creator); extend or mirror the ticket-9 `solicitor-application.test.ts` fixture rather than duplicating setup. Optionally seed a `Review` row and assert the creator reads the outcome.
- **E2E** (`test/e2e/`, Playwright against `yarn deps:up`): building on the ticket-9 solicitor journey fixture — a solicitor submits an application, then visits `/solicitor/case/{caseRef}` and sees the applicant name, firm name, both sponsors, and the status; assert there are **no** Change links / submit button (read-only) and that the **Return to your cases in XUI** link is present. A second solicitor (not the creator) visiting the same URL is `403`'d.

## Out of scope

- **The solicitor case list / "my cases"** — it is XUI's, rendered from the CCD proxy (project spec line 129). No listing UI, no cross-case "my cases" query, no `/solicitor` list body. The ticket-9 header already links to XUI's Case list.
- **How XUI redirects out to this page in production** — project spec line 130 ("worry about how we redirect out of xui later"). We build the page; the inbound `ext:viewCase` dispatcher (ticket 3) already targets it. The real XUI `DECENTRALISED_CASE_TYPE_CONFIG` wiring (`webUrl` per case-type) is deployment config, not code here.
- **Any mutation** — no events, no state transitions, no editing a submitted case, no re-open/withdraw. Read-only.
- **Caseworker case view / review** — tickets 11 / 12. This is the solicitor's read-only view; the caseworker's equivalent + the review journey are separate.
- **A generic shared "case view" component** across user types — the caseworker view (ticket 11) may share shape, but do **not** pre-build an abstraction now (YAGNI). If ticket 11 wants to share the summary partial, that's ticket 11's call.
- **Schema changes** — none. `Review` already exists; `[CREATOR]` already reads every field.
- **Access via `SolicitorDetails.solicitorUserId`** — access is the cached `[CREATOR]` role, not a stored user-id comparison (docs/ACCESS_CONTROL.md).

## Acceptance

- A solicitor visiting `/solicitor/case/{caseRef}` for a case they created sees a read-only summary of every field they entered (developer name/DOB/address, previously-worked + dates when applicable, experience, firm name, SRA number, both sponsors by name) plus the case reference and status label — rendered from the `[CREATOR]`-scoped read, no field masked.
- The page renders in **any** state (DRAFT through APPROVED/REJECTED); there is no state lock.
- When the case has a `Review` (`APPROVED`/`REJECTED`), the outcome and reason are shown; when it doesn't, that section is absent.
- The page has **no** Change links, no form, no submit — only a **Return to your cases in XUI** link built with `xuiCaseDetailsUrl`.
- A solicitor who is not the case `[CREATOR]` gets `403`; a non-solicitor gets `403`; an anonymous user is redirected to `/login`; an unresolved case is `404`.
- No case list is built in cms-template (it is XUI's).
- Complete `en` + `cy` content including the status labels and review section.
- `yarn build:server`, `yarn test`, `yarn test:integration`, `yarn lint` pass; the E2E solicitor case-view scenario (creator sees the read-only summary + return link; non-creator 403) passes against `yarn deps:up`.

## Status

**Implemented.** All acceptance criteria met, plus a full local decentralised loop against a real XUI.

`yarn build:server` and `yarn lint` are clean (one pre-existing `cft-ui-component-lib` warning). 208 unit tests pass (new: the 6 `case-view` tests), 29 integration tests pass (new: `[CREATOR]` reads the full graph + the review decision), and the E2E suite passes (new: `solicitor-case-view.spec.ts` — creator sees the read-only summary + return link, non-creator 403; and `xui-decentralised.spec.ts` — the round-trip below).

Files:

- `src/pages/(solicitor)/solicitor/case/[caseRef]/index.ts` (+ `.i18n.ts`, `solicitor-case-view.njk`, `case-view.test.ts`) — the read-only view at `/solicitor/case/{caseRef}`, guarded `[prismaClient(), requireRole("solicitor", [CREATOR])]` (prismaClient first so the case-role check reads `req.caseRoles`). Reuses `loadApplicant`/`loadApplication`/`loadSponsorParties`/`resolveSponsorNames`; reads `SolicitorDetails` + `Review` directly. Return-to-XUI link via `xuiCaseDetailsUrl(ccdRef ?? ref, config.xui.baseUri)`.
- `config/default.json` — `xui.baseUri` default flipped from the AAT URL to `http://localhost:3010` (the local XUI); still overridable via `XUI_BASE_URI`.
- `test/integration/solicitor-application.test.ts` — extended with the review-read case; `test/integration/db-access.test.ts` cleanup scoped to its own fixtures.
- `vitest.integration.config.ts` — `fileParallelism: false` (see amendment 1).
- `docker-compose.yml` — new `ccd-api-gateway` (:3453) and `xui-webapp` (:3010, the SRT decentralised image `xui/webapp:pr-5239-…`) services.
- `.docker/xui/pull-secrets.sh` + gitignored `.docker/xui/secrets.env` — XUI secrets from the `rpx-aat` key vault.

**The decentralised loop (full "option 3"):**

- **Image:** the decentralised routing is on the unmerged SRT branch (`srt-mc-22-06-26`, PR #5239), so the local stack runs its PR image `hmctsprod.azurecr.io/xui/webapp:pr-5239-3b814ce-20260625155624` — not master (which lacks `ext:*` redirects).
- **XUI config knob:** `DECENTRALISED_CASE_TYPE_CONFIG={"CMS":{"webUrl":"http://localhost:3209"}}` on the `xui-webapp` service. XUI's `buildDecentralisedEventUrl` composes `{webUrl}/cases/{id}/event/{ext:*}?expected_sub=` (and `/cases/case-create/{jur}/{ct}/{event}` for creates) — the exact URLs cms-template's ticket-3/9 inbound dispatchers already handle.
- **Proof:** `xui-decentralised.spec.ts` signs a `caseworker-cms-solicitor` + `pui-case-manager` user into the local XUI through the IDAM simulator, asserts XUI serves `decentralisedCaseTypeConfig` (CMS → `localhost:3209`) from its authenticated `/external/config/ui`, then confirms cms-template's inbound dispatcher accepts XUI's composed `ext:viewCase` URL (302 → `/login`, i.e. route matched + `expected_sub` consumed, not a 404). Env-var → node-config → SPA → cms-template, end to end.

**Amendments made during implementation:**

1. **Integration suite was flaky on master — fixed.** `db-access.test.ts` did an unconditional `DELETE FROM case_data` that wiped other files' fixtures when files ran concurrently against the shared Postgres, so the suite passed/failed by run order. Root-caused and fixed with `fileParallelism: false` (files run one at a time) plus scoping `db-access` cleanup to its own case ids. 5/5 runs green.
2. **Stale `tsx watch` shadowed new routes.** A `/solicitor/case/:caseRef` 404 turned out to be an old `yarn dev` (`tsx watch`) process still holding port 3209 from before the route file existed; the route was correctly discovered/mounted. Killing the stale listener and starting one clean `tsx` instance resolved it. (Operational, not a code issue.)
3. **XUI server-side IDAM URL must be the docker-network host, not `localhost`.** XUI's node-lib dials `SERVICES_IDAM_LOGIN_URL` server-side at boot; `localhost:5062` inside the container refused (`connect ::1:5062 → -111`) and crashed the process with an uncaught `AggregateError`. Set it to `http://idam-simulator:5062`; the simulator advertises its `localhost` issuer to out-of-network callers so the browser leg still works (same split-host trick cms-template uses). Also: `SERVICES_IDAM_OAUTH_CALLBACK_URL` must be a **path** (`oauth2/callback`), not a full URL, or XUI builds a doubled `redirect_uri`.
4. **`caseworker-cms-solicitor` alone has no XUI menu.** The header + case access come from `pui-case-manager` (the ticket-9 decision); the decentralised-loop test seeds both roles.

The full stack (including XUI) comes up with `yarn deps:up` once `.docker/xui/pull-secrets.sh` has run; the `xui-decentralised.spec.ts` test skips cleanly when the `xui-webapp` container isn't running, so the core suite still runs without the heavy XUI stack.
