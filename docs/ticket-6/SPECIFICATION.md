# Ticket 6 — Citizen application journey (start, save-and-continue, submit)

Builds the first end-to-end user journey in the service: a citizen applies to join HMCTS as a developer. The journey creates the CCD proxy case on start, persists answers to local Postgres on every page submit (so the applicant can leave and resume), lets the applicant pick two sponsors from developers whose case is `APPROVED`, and on submit transitions the case `DRAFT → AWAITING_SPONSOR`, mirrors the summary into CCD, and assigns `[SPONSOR_1]` / `[SPONSOR_2]` to the chosen sponsors.

This is the **first multi-page form** in the codebase — there is no journey/step engine to reuse, and this ticket deliberately does **not** build one. Ticket 6 sets the pattern the solicitor (ticket 9) and caseworker-review (ticket 12) journeys will follow: file-system-routed pages, one self-contained handler per page, hardcoded back/next links between pages, and per-page persistence. No step config, no flow engine, no shared ordering module — see [Design context](#design-context).

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ "User journey overview → Citizen", § "Case storage and synchronisation", § "Data structure", Tickets line 145), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model; `[CREATOR]` grants), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (RLS / masking the writes go through), [`../ticket-3/SPECIFICATION.md`](../ticket-3/SPECIFICATION.md) (`requireRole`, `setUser`, holding-page redirects), [`../ticket-4/SPECIFICATION.md`](../ticket-4/SPECIFICATION.md) (`prismaClient()`, `requireCaseState`, `req.db`), [`../ticket-5/SPECIFICATION.md`](../ticket-5/SPECIFICATION.md) (`createCase`, `submitEvent`, `assignCaseRole`, `refreshCaseRoles`, the CCD event contract). Code to build on: `src/libs/ccd-client/` (`#ccd-client`), `src/libs/prisma-client/` (`#prisma-client`), `src/libs/oidc/` (`#oidc`), `src/pages/(citizen)/apply-to-join-hmcts/(start)/` (the holding page this replaces), `prisma/schema.prisma` (the `Case` / `Application` / `Applicant` / `Address` / `SupportingStatement` models).

## Goal

After this ticket, a citizen signed in against the IDAM simulator can:

- Land on `/apply-to-join-hmcts/start`. With no in-progress application they see a start page; a **Start now** POST calls `createCase()`, writes the local `Case` (`DRAFT`) + `Applicant.userId = req.user.sub`, calls `refreshCaseRoles()` so `[CREATOR]` lands in the session, and redirects into the journey.
- Work through the applicant pages — name, date of birth, address, previous HMCTS employment (with a branching dates page), experience, sponsor selection — each **persisting to local Postgres on submit through `req.db`** (RLS-scoped as `[CREATOR]`). They can close the tab at any point and resume where they left off.
- Change the "previously worked at HMCTS" answer from **Yes** to **No** and have the previously-entered employment dates cleared (per the project spec's branching requirement).
- Select exactly **two** sponsors from a list of developers whose case is `APPROVED` (excluding themselves).
- Review answers on a check-your-answers page, then **Submit**: the local `Case` moves to `AWAITING_SPONSOR`, `dateSubmitted` is stamped, the `CcdCaseView` summary is pushed to CCD via `submitEvent("submitApplication", …)`, and each sponsor is granted `[SPONSOR_1]` / `[SPONSOR_2]` via `assignCaseRole()`.

Every page ships English + Welsh content, Zod validation at the handler boundary, and the correct `requireRole` / `requireCaseState` guards.

## Design context

**No step system — each page is self-contained.** There is no `STEPS` array, no `nextStep`/`previousStep`/`isSkipped`/`firstIncompleteStep` helper, no ordering module, no `JourneyFlowConfig`/`StepDefinition`. Each page is an ordinary file-system-routed GOV.UK page that knows three things locally: what it renders, how it validates its own fields (its Zod schema), and where its **Continue** POST redirects to next. Back links and Continue targets are hardcoded per page (the same way the existing `(shared)` pages hardcode their redirects). Branching is a single conditional `res.redirect` in the one page that branches (`previous-employment`), not a rule in a central table. "Where do I resume?" is answered by reading the persisted case, not by a step-index function. This is the deliberate consequence of the "don't build a flow engine" instruction: the journey is just seven pages wired to each other by hardcoded links, and the wiring is obvious from reading any single page.

**Writes go through `req.db`, scoped by case id — not role-gated.** Every persistence call in the journey uses an RLS-scoped `withCase` transaction. The INSERT/UPDATE/DELETE *row* policies (`prisma/db-access.sql`, e.g. `applicant_insert ... WITH CHECK (app_bypass() OR (case_id = app_case()))`) are purely case-scoped — they do **not** check for `[CREATOR]`. A citizen inserts and updates freely as long as `app.case_id` matches the row's case. The `[CREATOR]` role only gates the per-**column** update masking (the `applicant_v` INSTEAD OF trigger + `column_role_access` seed), which is what allows the data-entry pages to write name / DOB / experience while a sponsor could only read them. So no journey code needs to set roles to write, and there are **no privileged (bypass) writes** in this ticket.

**The case is created before any answers exist.** Per the project spec, the CCD shell is created *when the application starts* — i.e. on the start-page POST, before the name is known. `createCase()` is therefore called with an empty/near-empty `CcdCaseViewData` shell. The `CcdCaseView` mirror fields (`firstName`, `lastName`, `dateSubmitted`) are only pushed to the CCD proxy at **submit** time via `submitEvent("submitApplication", …)` — there is no CCD event for per-field DRAFT updates in ticket 5's event set, and the project spec's "system of record is local" model means DRAFT answers legitimately live only in local Postgres until submission. The local `CcdCaseView` row is kept in step with the name locally so the submit delta is a simple read.

**The start-POST create is a normal `withCase`, not a bypass.** The start URL (`/apply-to-join-hmcts/start`) has no `:caseRef`, so `prismaClient()` short-circuits (`prisma-client.ts:47-49`) and `req.db` is undefined there — *not* because a citizen can't insert, but because the middleware auto-scopes off a param that doesn't exist yet. The handler generates the local `Case.id` (uuid) up front and opens its own `withCase({ id: req.user.sub, roles: ["[CREATOR]"] }, caseUuid, …)`; setting `app.case_id = caseUuid` satisfies the insert `WITH CHECK` for the `Case`, `Applicant`, and `CcdCaseView` rows. No `withBypass`.

**Two cross-case *reads* need `withBypass` — the only bypass sites in this ticket.**
1. **Resume lookup.** The start page must detect whether the signed-in citizen already has a `DRAFT` case. Per-case RLS can't answer "any of my cases" without a case id in hand, so a small `withBypass` helper reads `Case` joined to `Applicant` filtered by `applicant.user_id = req.user.sub` and `state = DRAFT`, returning only the reference. (`session.caseRoles` holds `[CREATOR]` keyed by the *CCD* id, not the local `Case.id`, so it isn't a direct substitute — the local lookup by sub is the reliable path.)
2. **Sponsor directory.** The sponsor-selection page lists developers whose case is `APPROVED` across all cases — inherently a cross-case aggregate that per-case RLS blocks. A dedicated `withBypass` helper returns only `{ userId, firstName, lastName }` for `APPROVED` cases, excluding the current applicant. Both are small, reviewable bypass sites per `CASE_FIELD_ACCESS.md` § "Bypass for admin and cron"; they expose only the applicant name that `[SPONSOR_1|2]` are already permitted to read.

**A schema addition is required: the applicant's IDAM sub.** `assignCaseRole(userId, caseId, role)` needs each sponsor's IDAM sub, and the sponsor directory needs to carry it. Nothing in the current schema stores the sub of the person a case belongs to (only the audit trail records actors). Ticket 6 adds `userId` to `Applicant`, written at `createCase` time from `req.user.sub`. See Deliverable 5.

**Branching clears skipped data.** When the applicant answers **No** to "previously worked at HMCTS" after previously answering **Yes**, the employment-date fields are nulled on the same submit that records the **No**. This is the project spec's "changing your answer would have to clear data" requirement. The clear happens in the `previous-employment` POST handler, not in a generic engine.

## Deliverables

### 1. Journey route layout and the per-page pattern

Replace the `(start)` holding page and add each page under a `[caseRef]` segment so `prismaClient()` can scope it:

```
src/pages/(citizen)/apply-to-join-hmcts/
├── (start)/
│   ├── start.ts            # GET: start-or-resume; POST: createCase → redirect to first page
│   └── start.njk
└── [caseRef]/
    ├── name/                       name.ts + name.njk
    ├── date-of-birth/              date-of-birth.ts + date-of-birth.njk
    ├── home-address/               home-address.ts + home-address.njk
    ├── previous-employment/        previous-employment.ts + previous-employment.njk   # Yes/No branch
    ├── previous-employment-dates/  previous-employment-dates.ts + …njk                # only reached via the Yes branch
    ├── experience/                 experience.ts + experience.njk
    ├── sponsors/                   sponsors.ts + sponsors.njk
    └── check-answers/              check-answers.ts + check-answers.njk               # summary + Submit
```

There is **no** `journey.ts`, no step array, no navigation helper. Each page hardcodes its own back-link and its own Continue target — the same convention the existing `(shared)` pages already use for their redirects. The page order is:

`start → name → date-of-birth → home-address → previous-employment → (previous-employment-dates when "Yes") → experience → sponsors → check-answers → submit`

Routing notes (this router uses `()` route-group folders that don't appear in the URL and named files that map to path segments — see the existing `(start)/start.ts` → `/apply-to-join-hmcts/start`):

- The canonical start URL stays `/apply-to-join-hmcts/start` (the login/holding redirect in `(shared)/(oauth2-callback)/oauth2-callback.ts` already points there). Align the index-page **Start now** button (`src/pages/index.njk`, currently `href="/apply-to-join-hmcts"`) to `/apply-to-join-hmcts/start`.
- Page URLs are `/apply-to-join-hmcts/{caseRef}/{page}` where `caseRef` is the local `Case.reference`. `prismaClient()` keys on `req.params.caseRef` and opens the RLS transaction; `req.db` is the scoped client in every handler.

Every page mounts the same guard stack:

```ts
export const GET  = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), handler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), submit];
```

`requireCaseState("DRAFT")` means a case already submitted (or further along) 409s out of the journey rather than being editable — the guard the project spec calls for.

**Each handler is self-contained.** A typical page: GET reads the one or two fields it owns from `req.db` and renders; POST validates its own Zod schema, writes those fields through `req.db`, and `res.redirect`s to its hardcoded next page (on validation failure it re-renders with errors, no write). Nothing imports a shared step definition; if you want to know what comes after `home-address`, you read `home-address.ts`. Read shapes are defined inline in the handler that reads them (per CLAUDE.md — no shared `types.ts`).

### 2. Start / resume page (`(start)/start.ts`)

**GET** — start-or-resume:
- Resolve whether the citizen has an in-progress `DRAFT` case via a `findDraftCaseForCitizen(req)` helper (Deliverable 6). If one exists, render the start page in **resume** mode: a "You have an application in progress" panel with a **Continue** button linking to `/apply-to-join-hmcts/{caseRef}/check-answers`. The check-answers page renders every answer pre-filled with **Change** links, and "Not provided" (with a Change link) for anything not yet entered — so the applicant sees at a glance what's left and jumps straight to it. No first-incomplete-step index is computed; the summary page reading the persisted case is enough.
- Otherwise render **start** mode: intro + eligibility copy + a **Start now** button that POSTs to the same URL.

**POST** — create the case:
1. `createCase(req.user, {})` → `{ caseRef, ccdId }` (empty shell; CCD auto-assigns `[CREATOR]`).
2. Generate the local `Case.id` (uuid) and open `withCase({ id: req.user.sub, roles: ["[CREATOR]"] }, caseUuid, async (db) => …)`. Inside it, create the `Case` (`id = caseUuid`, `reference = caseRef`, `state = DRAFT`), the `CcdCaseView` (`ccdRef = ccdId`, `state = DRAFT`), and the `Applicant { userId: req.user.sub }`. All three inserts satisfy the case-scoped `WITH CHECK` because `app.case_id = caseUuid`. This is an ordinary scoped write — **not** `withBypass`, and it does not touch `app.locals.unscopedDb`.
3. `await refreshCaseRoles(req, ccdId)` so `[CREATOR]` enters `session.caseRoles[ccdId]` for the subsequent step requests.
4. Redirect `302 → /apply-to-join-hmcts/{caseRef}/name`.

If a `DRAFT` case already exists, POST does not create a second one — it redirects to the existing case's check-answers page (guards against double-submit / refresh).

Content (`en` / `cy`): service intro, eligibility bullets ("You'll need: your address, dates of any previous HMCTS employment, the names of two current HMCTS developers willing to sponsor you"), **Start now** / **Dechrau nawr**, resume-panel copy.

### 3. Applicant data-entry pages

Each page: GET pre-fills from `req.db`; POST validates with Zod, persists through `req.db`, redirects to its hardcoded next page. On validation failure, re-render the page with a `govukErrorSummary` and inline errors, HTTP 200, no persistence. `Back` links are hardcoded to the previous page. The next/previous targets for each page follow the order listed in Deliverable 1.

| Page / route | Fields → model | Zod rules | Notes |
|---|---|---|---|
| `name` | `Applicant.firstName`, `lastName` | both required, trimmed, 1–100 chars | first real page after start |
| `date-of-birth` | `Applicant.dateOfBirth` | `govukDateInput` 3-part; valid calendar date; in the past; applicant ≥ 16 | store as `@db.Date` |
| `home-address` | `Address.line1/line2/town/postcode` (+ link `Applicant.address`) | `line1`, `town`, `postcode` required; UK postcode format on `postcode`; `line2` optional | create/attach the `Address` row on first save |
| `previous-employment` | `Application.previouslyWorkedAtHmcts` | required boolean (Yes/No radios) | **branch point** — see Deliverable 4 |
| `previous-employment-dates` | `Application.previousEmploymentFrom/To` | both required dates; `from ≤ to`; both in the past | only reached from the **Yes** branch; its own GET redirects to `experience` when `previouslyWorkedAtHmcts !== true` |
| `experience` | `Application.experience` | required, 10–2000 chars | free-text `govukCharacterCount` |

All fields above carry `@access CREATOR:CRU` (or `CREATOR:CR`) in the existing schema, so `req.db` writes succeed for the `[CREATOR]` applicant and are audit-logged automatically.

Every page: `requireRole("citizen")`, `requireCaseState("DRAFT")`; full `en`/`cy` content (labels, hints, button text, and every validation message).

### 4. Branching and clear-on-change (`previous-employment`)

The branch is a single conditional in the one page that owns it — no shared rule:

- The `previous-employment` POST records the boolean, then in the same handler:
  - **Yes** → `res.redirect` to `.../previous-employment-dates`.
  - **No** → in the same transaction, null `previousEmploymentFrom` and `previousEmploymentTo` (clear any previously-entered dates), then `res.redirect` to `.../experience`.
- `previous-employment-dates` GET reads `previouslyWorkedAtHmcts` from `req.db`; if it isn't `true`, it `res.redirect`s to `.../experience` rather than rendering (guards against direct URL access after a No). Its Continue POST redirects to `.../experience`.
- No other page knows about the branch — the two pages either side just link to their fixed neighbours.

### 5. Sponsor selection + approved-developer directory + schema addition

**Schema addition** — add the applicant sub so sponsors are discoverable and assignable:

```prisma
model Applicant {
  // …existing fields…
  /// @access CREATOR:CR
  userId String? @map("user_id")
}
```

Run `yarn db:generate` (regenerates `prisma/db-access.sql`) and `yarn db:migrate:dev` (new migration + apply SQL). Written once, at `createCase` time (Deliverable 2). `@access CREATOR:CR` keeps it readable within a case only by the creator; the cross-case directory reads it via `withBypass`.

**Approved-developer directory** — a helper (colocated with the sponsors page, or in a small `src/libs/…`-shaped module if it proves shared):

```ts
export async function listApprovedDevelopers(app: Express, excludeUserId: string):
  Promise<{ userId: string; firstName: string; lastName: string }[]>;
```

Reads via `withBypass` (cross-case aggregate that RLS blocks): local `Case` rows where `state = APPROVED`, joined to `Applicant`, returning only `userId` + name, excluding `excludeUserId` (the applicant themselves) and any candidate missing a `userId`.

**`sponsors` page**:
- GET renders a multi-select (two `govukSelect`s or a checkbox list constrained to two) of approved developers by name. If fewer than two approved developers exist, render an explanatory state (cannot proceed) — copy in `en`/`cy`.
- POST validates: exactly two distinct sponsors selected, both still in the approved list, neither is the applicant. Persist the selection as the applicant's intent — store the two chosen sponsor `userId`s on the case for the submit step to consume (add a minimal representation; simplest is two nullable fields on `Application`, e.g. `sponsor1UserId` / `sponsor2UserId`, each `/// @access CREATOR:CRU`, added in the same migration). Redirect to `check-answers`.
- Roles are **not** assigned here — assignment happens atomically at submit (Deliverable 7), so an abandoned draft never leaves dangling `[SPONSOR_*]` grants.

> Selection stored on the case (not assigned immediately) keeps DRAFT free of side effects on other users and makes submit the single place `assignCaseRole` runs — consistent with ticket 5 shipping `assignCaseRole` as a helper for a later wiring point.

### 6. Check-your-answers (`check-answers`)

A single summary page that reads the whole case from `req.db` and renders it. It is the resume target and the submit surface, but it holds no step config — it just reads the persisted case:

- **Summary**: `govukSummaryList` of every answer with **Change** links back to each page. The employment-dates row is omitted when `previouslyWorkedAtHmcts === false`. Any missing required answer renders as "Not provided" with its Change link — this is what makes the page double as the resume view (Deliverable 2).
- **Submit CTA**: the page computes, inline, whether every required answer is present (a plain check over the fields it already read — not a step-index call). If complete, the primary CTA is **Submit application** (POSTs here). If incomplete, show the Change links only; the Submit button is not rendered (and the POST re-validates and refuses — see Deliverable 7).
- GET: `requireRole("citizen")`, `prismaClient()`, `requireCaseState("DRAFT")`.
- POST is the submit (Deliverable 7).

### 7. Submit handler (`check-answers` POST)

Runs only when every required answer is present (re-validate server-side; if incomplete, re-render the hub pointing at the first gap). Ordered so a failure can't half-submit:

1. **Re-validate** the full application server-side (defence-in-depth over the per-page schemas).
2. **CCD event** — `submitEvent(req.user, ccdId, "submitApplication", { firstName, lastName, dateSubmitted, caseReferenceShort })`. This transitions the CCD proxy `Draft → AwaitingSponsor` and mirrors the summary fields.
3. **Local state** — through `req.db`: set `Case.state = AWAITING_SPONSOR`, `Application.dateSubmitted = now`, and update the local `CcdCaseView` (`firstName`, `lastName`, `state`, `updatedAt`) to match what was pushed.
4. **Sponsor roles** — `assignCaseRole(sponsor1UserId, ccdId, "[SPONSOR_1]")` and `assignCaseRole(sponsor2UserId, ccdId, "[SPONSOR_2]")`. `assignCaseRole` is idempotent on CCD's side (ticket 5), so a retried submit is safe.
5. Redirect to a confirmation page — **Application submitted** with the case reference and "what happens next" (your sponsors will be asked to provide a supporting statement). Add `(citizen)/apply-to-join-hmcts/[caseRef]/confirmation/` (GET only, `requireRole("citizen")`, `prismaClient()`; readable in `AWAITING_SPONSOR`).

Failure handling: if the CCD `submitEvent` throws (`CcdClientError`), do not flip local state — surface an error and let the applicant retry from the hub (state stays `DRAFT`). If a later step fails after the CCD transition, log and surface; the case is recoverable because the transition is idempotent and role assignment is idempotent. Keep this thin — no bespoke saga/rollback machinery (out of scope).

### 8. i18n

- Per-page `en` / `cy` objects colocated in each handler (matches the existing `start.ts` / `caseworker.ts` convention), covering titles, labels, hints, button text, and **every** validation message.
- Reuse the shared `src/locales/en.ts` / `cy.ts` globals (`continue`, `save`, `back`, `errorSummaryTitle`, `submit`, …) for cross-page furniture; add journey-specific shared keys there only if used on 3+ pages.
- Welsh must be present and complete, not English placeholders.

### 9. Tests

- **Unit** (`*.test.ts` colocated), Prisma + `#ccd-client` mocked:
  - Per-page Zod schema tests — valid/invalid for each field (DOB age boundary, postcode format, from ≤ to, sponsor count = 2 and distinct, experience length).
  - `previous-employment` branch: POST **Yes** redirects to `previous-employment-dates`; POST **No** redirects to `experience`. `previous-employment-dates` GET redirects to `experience` when the answer isn't Yes.
  - `previous-employment` clear-on-change: Yes→No nulls the dates.
  - Start POST: creates case once; existing DRAFT redirects instead of re-creating.
  - Submit handler order: CCD failure leaves state `DRAFT`; success path calls `submitEvent` then `assignCaseRole` ×2.
  - `listApprovedDevelopers` excludes the applicant and `userId`-less candidates.
- **Integration** (`test/integration/`, real Postgres + RLS): a `[CREATOR]` applicant reads/writes their own answers through `req.db`; a non-creator citizen cannot read the draft. Directory `withBypass` read returns approved developers.
- **E2E** (`test/e2e/`, Playwright against the local stack): citizen signs in → start → completes all pages (incl. Yes-branch and the No-skip) → picks two sponsors → CYA → submit → confirmation; and a resume flow (leave mid-journey, sign back in, land on the hub, continue). Assert the case reaches `AWAITING_SPONSOR`.

## Out of scope

- **Citizen dashboard** for completed / post-submission cases and the "cases you've been asked to vouch for" list — ticket 7. Ticket 6 resumes only *DRAFT* applications; a submitted case shows the confirmation page, not a dashboard.
- **Sponsor endorsement journey** (providing supporting statements, `sponsorEndorsement` event, `AwaitingSponsor → AwaitingReview`) — ticket 8.
- **Solicitor application journey** (condensed single-page variant) — ticket 9; ticket 6 is citizen-only.
- **Caseworker review** (`approveApplication` / `rejectApplication`) — ticket 12. Cases only become `APPROVED` (and thus their applicants selectable as sponsors) once ticket 12 lands; until then the sponsor list may legitimately be empty and the "fewer than two approved developers" state is expected.
- **Supporting-document upload**, **Gov Notify**, **work allocation**, **XUI jailbreak** — project-spec non-goals.
- **Any journey/step/flow engine** — no step array, no `nextStep`/`isSkipped`-style navigation module, no section/task-list config, no show-conditions framework. Pages link to each other with hardcoded URLs; branching is one `if` in one handler. This is a hard constraint for this ticket, not a deferral.
- **Per-field DRAFT sync into CCD** — no event exists for it in ticket 5; CCD is updated only at submit.
- **Retry/rollback saga** around the multi-step submit — thin failure handling only.

## Acceptance

- A citizen with no case visiting `/apply-to-join-hmcts/start` sees the start page; **Start now** creates exactly one local `Case` (`DRAFT`) + `Applicant` (`userId = sub`) and a CCD proxy case, and lands on `.../{caseRef}/name`. `session.caseRoles[ccdId]` contains `[CREATOR]`.
- Every step persists through `req.db` (RLS as `[CREATOR]`): reloading a step shows saved values; the audit trail records the writes.
- Answering **No** to previous employment after previously answering **Yes** clears `previousEmploymentFrom/To`; the dates page is skipped in navigation and redirects to `experience` on direct access.
- The sponsors page lists only `APPROVED`-case developers, never the applicant; submitting fewer than or more than two, or a duplicate, is rejected with a Welsh/English error.
- **Submit** transitions local `Case` to `AWAITING_SPONSOR`, stamps `dateSubmitted`, pushes `submitApplication` to CCD (proxy → `AwaitingSponsor`), updates local `CcdCaseView`, and assigns `[SPONSOR_1]`/`[SPONSOR_2]` to the two sponsors; the confirmation page shows the case reference.
- A CCD `submitEvent` failure leaves the local case in `DRAFT` and the applicant can retry.
- A signed-in citizen with a `DRAFT` case returning to `/apply-to-join-hmcts/start` is offered **Continue** to the check-answers page, which shows completed answers and "Not provided" gaps with Change links to finish them.
- All step pages carry both `requireRole("citizen")` and `requireCaseState("DRAFT")`; a non-`DRAFT` case 409s; an anonymous user is redirected to `/login`.
- Complete `en` + `cy` content on every page including all validation messages.
- `yarn build:server`, `yarn test`, `yarn test:integration`, `yarn lint` pass; the E2E citizen journey (start → submit → confirmation) and resume flow pass against `yarn deps:up`.

## Status

**Implemented.** 74 unit tests, 15 integration tests, and 11 E2E tests (9 pre-existing auth + 2 new citizen-journey) pass; `build:server` and `lint` are clean.

Pages live under `src/pages/(citizen)/apply-to-join-hmcts/`: the rewritten `(start)/start.ts` plus one directory per page under `[caseRef]/` (`name`, `date-of-birth`, `home-address`, `previous-employment`, `previous-employment-dates`, `experience`, `sponsors`, `check-answers`, `confirmation`). Each page file is `index.ts` — the router maps a named file `x/x.ts` to `/x/x`, so `index.ts` is required to get `/x`. No `journey.ts` / step engine, as specified: pages hardcode their neighbours and the one branch is a single `if` in `previous-employment`.

**Amendments made during implementation (all corrections to earlier assumptions in this spec):**

1. **Identity uses `req.user.uid`, not `sub`.** The IDAM simulator issues the email as the `sub` claim but a real uuid as `uid`. The audit trigger casts `app.user_id::uuid`, and CCD/RAS key on the uuid, so a `sub`-as-email identity fails on the first write. Added `uid` to `CmsUser` (populated from `userInfo.uid` in `/oauth2-callback`); `withCase`, `Applicant.userId`, `resolveRolesForCase`, and `assignCaseRole` all use `uid`. `sub` stays the XUI `expected_sub` contract.
2. **No privileged writes.** The insert/update RLS policies are case-scoped, not `[CREATOR]`-gated (`prisma/db-access.sql`), so the start-page create is an ordinary `withCase` where the handler mints `Case.id` up front. The only `withBypass` sites are the two cross-case *reads* (resume lookup, approved-developer directory) plus the sponsor-name lookup on check-answers.
3. **`prismaClient()` caseRoles lookup fixed.** The session cache is keyed by CCD id (from RAS) but the middleware looked it up by local `Case.id`; it now resolves the case's `ccdRef` first. This latent ticket-4/5 mismatch surfaced because ticket 6 is the first `[CREATOR]` read path.
4. **Local-simulator detection widened to protocol-based.** `client.ts` and `logout.ts` keyed "is this the simulator?" on `hostname === "localhost"`; the running simulator advertises its docker-network issuer (`http://idam-simulator:5062/o`) to host callers too, so detection now keys on `http:`. `config/default.json` issuer + `SIMULATOR_JWT_ISSUER` aligned to `idam-simulator:5062/o`, with an `/etc/hosts` alias `idam-simulator → 127.0.0.1` so the host app and browser resolve it. Existing auth E2E URL assertions updated accordingly.

**Schema:** added `Applicant.userId` and `Application.sponsor1UserId` / `sponsor2UserId` (all `@access CREATOR:C*`), migration `20260701121810_applicant_userid_and_sponsors`. Note: when regenerating `db-access.sql` after adding columns to an `@access` model, the masking views must be `DROP … CASCADE`d before re-apply (a `CREATE OR REPLACE VIEW` can't reorder columns) — `db:migrate:dev` on a fresh DB handles this; an in-place re-apply needs the manual drop.
