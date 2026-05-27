# Ticket 5 — CCD case-type, CCD client, S2S, and RAS integration

Lands the centralised-view and case-access plumbing — the CCD proxy case (mirroring the local case for cross-system visibility) and the Role Assignment Service integration that completes gate 2 of the access-control model. After this ticket, `resolveRolesForCase` returns real bracketed case-role names, the `prismaClient()` middleware's `app.user_roles` carries the full union (user-type role + case roles), gate 3's RLS policies have something to filter on, and tickets 6 / 8 / 9 / 12 can wire the CCD client into the actual user journeys.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ "Case storage and synchronisation", § "Access control", Tickets line 143), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model, gate 2), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (what RLS consumes), [`../ticket-4/SPECIFICATION.md`](../ticket-4/SPECIFICATION.md) (the `prismaClient()` middleware that calls `resolveRolesForCase`). External: [`apps/ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/v2/external/controller/CaseController.java`](../../../../ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/v2/external/controller/CaseController.java), [`apps/am/am-role-assignment-service/`](../../../../am/am-role-assignment-service/), [`platops/cnp-api-docs/docs/specs/ccd-data-store-api.v2_external.json`](../../../../../platops/cnp-api-docs/docs/specs/ccd-data-store-api.v2_external.json), [`platops/cnp-api-docs/docs/specs/am-role-assignment-service.json`](../../../../../platops/cnp-api-docs/docs/specs/am-role-assignment-service.json). Node patterns to mirror: [`apps/pcs/pcs-api/src/e2eTest/utils/actions/custom-actions/createCaseAPI.action.ts`](../../../../pcs/pcs-api/src/e2eTest/utils/actions/custom-actions/createCaseAPI.action.ts) (CCD), [`apps/xui/rpx-xui-webapp/api/roleAccess/roleAssignmentService.ts`](../../../../xui/rpx-xui-webapp/api/roleAccess/roleAssignmentService.ts) (RAS). Java reference for the canonical RAS query shape: [`apps/ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/data/casedataaccesscontrol/RoleAssignmentQuery.java`](../../../../ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/data/casedataaccesscontrol/RoleAssignmentQuery.java).

## Goal

After this ticket:

- The citizen / solicitor "start application" step calls `createCase()`, which returns a `caseRef` (stored on the local `Case.ccdRef`); CCD auto-assigns `[CREATOR]` to the user in RAS as a side-effect.
- State transitions on the local case (`DRAFT → AWAITING_SPONSOR → AWAITING_REVIEW → APPROVED|REJECTED`) are mirrored into the CCD proxy case via `submitEvent()`. Only the `CcdCaseView` fields go over the wire; rich data stays in local Postgres.
- `resolveRolesForCase(userId, caseId)` is no longer a stub. It returns bracketed case-role names (`[CREATOR]`, `[SPONSOR_1]`, `[SPONSOR_2]`) from RAS. The `prismaClient()` middleware passes them into `app.user_roles`, completing gate 3.
- `assignCaseRole(actorId, caseId, role, assignedBy)` is available for the sponsor-selection step (ticket 8) to assign `[SPONSOR_1]` / `[SPONSOR_2]`.
- `yarn deps:up` brings a complete local CCD + RAS + S2S stack alongside the existing Postgres / Redis / IDAM-simulator.

## Design context

**Why one lib for CCD + RAS.** CCD ops and RAS case-role assignments are tightly coupled in practice: same auth (Bearer + S2S), same case-id key, same lifecycle (`[CREATOR]` lands in RAS as a side-effect of CCD case creation), same operational unit when a case progresses. They live in `src/libs/ccd-client/`. The existing `src/libs/role-assignment-service/` and its `#role-assignment-service` subpath import are retired by this ticket.

**Role naming.** Already settled by `ACCESS_CONTROL.md`. User-type roles in `SCREAMING_SNAKE` (`CASEWORKER`); case roles bracket-wrapped (`[CREATOR]`, `[SPONSOR_1]`). The database treats both as opaque strings; the textual convention exists for code-review legibility and audit-log greppability.

**State names.** Prisma's `CaseState` enum is canonical: `DRAFT`, `AWAITING_SPONSOR`, `AWAITING_REVIEW`, `APPROVED`, `REJECTED`. CCD's `State.json` uses PascalCase per CCD convention: `Draft`, `AwaitingSponsor`, `AwaitingReview`, `Approved`, `Rejected`. The mapping lives in `libs/ccd-client/`. The current `libs/ccd-definition/State.json` (`Submitted` / `UnderReview`) is **revised** to match.

**System credentials.** `assignCaseRole` from a citizen request can't elevate-assign roles to a third-party sponsor — RAS rejects it. The cms-template needs a system caseworker user (config: `idam.systemUserSub`, `idam.systemUserPassword`) whose IDAM token authorises the assignment. The token-acquisition mechanism reuses the existing `libs/oidc/` client-credentials path if it covers this, otherwise a small follow-up.

## Deliverables

### 1. CCD case-type definition (`src/libs/ccd-definition/`)

Revise the existing JSON scaffold:

| File | Action |
|---|---|
| `State.json` | Replace `Submitted` / `UnderReview` with `AwaitingSponsor` / `AwaitingReview`. Final: `Draft`, `AwaitingSponsor`, `AwaitingReview`, `Approved`, `Rejected`. |
| `CaseEvent.json` + `CaseEventToFields.json` | Events listed below. |
| `CaseField.json` | `CcdCaseView` mirror fields only: `firstName` (Text), `lastName` (Text), `applicantEmail` (Email), `dateSubmitted` (Date), `caseReferenceShort` (Text). Rich data stays in local Postgres. |
| `AuthorisationCaseType.json`, `AuthorisationCaseEvent.json`, `AuthorisationCaseState.json`, `AuthorisationCaseField.json` | Role-permission grids using the canonical role names: user types (`citizen`, `caseworker-cms`, `caseworker-cms-solicitor`) and case roles (`[CREATOR]`, `[SPONSOR_1]`, `[SPONSOR_2]`). |
| `Searchable=true` | Set on `firstName`, `lastName`, `applicantEmail`, `dateSubmitted` for workbasket / Elasticsearch indexing. |
| `README.md` | Updated to describe the new state machine and the event-id contract that `libs/ccd-client/` honours. |
| `CaseTypeTab.json` | **Not added.** XUI tabs are not used — cms-template renders its own case view. |

Events:

| Event id | PreState → PostState | Triggered by |
|---|---|---|
| `createCase` | (none) → `Draft` | Citizen / solicitor starts the application |
| `submitApplication` | `Draft` → `AwaitingSponsor` | Citizen submits with two sponsors selected |
| `sponsorEndorsement` | `AwaitingSponsor` → `AwaitingSponsor` | Citizen sponsor records their supporting statement (second invocation transitions to `AwaitingReview` via a CCD about-to-submit callback that checks both statements present) |
| `approveApplication` | `AwaitingReview` → `Approved` | Caseworker |
| `rejectApplication` | `AwaitingReview` → `Rejected` | Caseworker |
| `ext:reviewApplication` | (no state change) | XUI inbound deep-link (ticket 3) |
| `ext:viewCase` | (no state change) | XUI inbound deep-link (ticket 3) |

Import: `POST {ccd.definitionStoreUrl}/import` with multipart-form ZIP of the JSON, IDAM bearer (a user with `ccd-import` role) + S2S token. The `ccd-definition-importer` one-shot container in `docker-compose.yml` does this on first boot.

### 2. S2S client (`src/libs/s2s/`)

Plain TS folder following the `libs/oidc/` / `libs/xui-bridge/` shape.

```
src/libs/s2s/
├── index.ts          # barrel — exports { getS2sToken }
└── s2s.ts            # getS2sToken() — memoised, TOTP-signed lease
```

`getS2sToken(): Promise<string>` — returns a memoised JWT. Refresh when the decoded `exp` claim is within 30 seconds of now, or when a caller signals a 401 via an out-of-band reset.

Internals:

```
POST {config.s2s.url}/lease
body: { microservice: config.s2s.microservice,
        oneTimePassword: totp(config.s2s.secret) }
```

TOTP library choice (`otpauth`, `speakeasy`, or equivalent) decided at implementation time.

Register `#s2s` in `package.json#imports` matching the `#oidc` / `#prisma-client` precedent.

Tests: unit test for `getS2sToken` mocking `fetch` + a stub TOTP; covers memoisation, expiry-based refresh, and the lease payload shape.

### 3. CCD + RAS client (`src/libs/ccd-client/`)

Re-add the lib (deleted in commit `a1f1f19`).

```
src/libs/ccd-client/
├── index.ts          # barrel — re-exports everything below
├── ccd.ts            # createCase, submitEvent
├── role-resolver.ts  # resolveRolesForCase  (replaces the libs/role-assignment-service stub)
└── role-writer.ts    # assignCaseRole
```

Subpath import: `#ccd-client` registered in `package.json#imports`; `#role-assignment-service` removed.

#### `ccd.ts` — CCD data ops

```ts
export async function createCase(
  user: CmsUser,
  shellData: CcdCaseViewData
): Promise<{ caseRef: string; ccdId: string }>;

export async function submitEvent(
  user: CmsUser,
  ccdId: string,
  eventId: string,
  dataDelta: Partial<CcdCaseViewData>
): Promise<void>;
```

Two-phase pattern per CCD's contract:

1. **Fetch event token**: `GET {ccd.dataStoreUrl}/case-types/CMS/event-triggers/{eventId}` (create) or `/cases/{caseId}/event-triggers/{eventId}` (state change). Response carries an `event_token`.
2. **Submit content**: `POST {ccd.dataStoreUrl}/case-types/CMS/cases` (create) or `POST /cases/{caseId}/events` (event). Body:
   ```json
   { "data": { "firstName": "...", "lastName": "...", ... },
     "event": { "id": "createCase", "summary": "Application started", "description": "..." },
     "event_token": "<from step 1>",
     "ignore_warning": true }
   ```

Headers on both phases:

```
Authorization: Bearer <user.accessToken>
ServiceAuthorization: Bearer <getS2sToken()>
experimental: true
Content-Type: application/json
Accept: application/vnd.uk.gov.hmcts.ccd-data-store-api.case-event-creation.v2+json
```

The `Accept` shape matches CCD's `V2.EXPERIMENTAL_HEADER` constant.

Errors wrapped in a typed `CcdClientError` carrying HTTP status + CCD response body. Callers decide whether to retry.

#### `role-resolver.ts` — RAS read

`resolveRolesForCase(userId: string, caseId: string): Promise<string[]>` replaces the stub.

```
POST {config.ras.url}/am/role-assignments/query
body: { actorId: [userId],
        attributes: { caseId: [caseId] },
        roleType: ["CASE"] }
headers: Authorization: Bearer <system-or-user-token>
         ServiceAuthorization: Bearer <getS2sToken()>
```

Filter the `roleAssignmentResponse[]` to `status === "LIVE"`; map `roleName`; return `string[]`. Values are already bracket-wrapped by RAS convention (`[CREATOR]`, `[SPONSOR_1]`, …).

#### `role-writer.ts` — RAS write

`assignCaseRole(actorId: string, caseId: string, role: string, assignedBy: string): Promise<void>` — new.

```
POST {config.ras.url}/am/role-assignments
body: { roleRequest: { assignerId: assignedBy,
                       process: "cms-template",
                       reference: <uuid>,
                       replaceExisting: false },
        requestedRoles: [{ actorIdType: "IDAM",
                           actorId,
                           roleType: "CASE",
                           roleName: role,
                           grantType: "SPECIFIC",
                           classification: "PUBLIC",
                           readOnly: false,
                           attributes: { caseId,
                                         jurisdiction: "DTSSE",
                                         caseType: "CMS" } }] }
headers: Authorization: Bearer <system-user IDAM token>
         ServiceAuthorization: Bearer <getS2sToken()>
```

`assignedBy` is the system caseworker user from `config.idam.systemUserSub`. The IDAM token for that user is acquired via the existing `libs/oidc/` machinery (client credentials or password grant — implementation-time decision).

#### `index.ts` — barrel

```ts
export { createCase, submitEvent, CcdClientError, type CcdCaseViewData } from "./ccd.js";
export { resolveRolesForCase } from "./role-resolver.js";
export { assignCaseRole } from "./role-writer.js";
```

#### Tests

Unit tests mocking `fetch`, one file per source file:

- `ccd.test.ts` — token-then-content flow for both create and event paths; header construction; `CcdClientError` mapping.
- `role-resolver.test.ts` — query body construction; `LIVE` filtering; mapping to `string[]`.
- `role-writer.test.ts` — assignment payload shape; idempotency edge (`replaceExisting: false`).

No integration tests until the docker stack (Deliverable 4) is in place.

### 4. Config + `docker-compose.yml`

#### Config additions

`config/default.json`:

```jsonc
{
  "ras": {
    "url": "http://localhost:4096"
  },
  "idam": {
    // ... existing keys ...
    "systemUserSub": "cms-template-system@hmcts.net",
    "systemUserPassword": "changeme-local"
  }
}
```

Map each new key in `config/custom-environment-variables.json`.

#### docker-compose.yml completion

The current file has CCD + service-auth-provider services commented out. Uncomment and bring them up to date:

| Service | Image | Port | Notes |
|---|---|---|---|
| `ccd-postgres` | `postgres:14-alpine` | 5050 | Backs data-store + definition-store |
| `elasticsearch` | `docker.elastic.co/elasticsearch/elasticsearch:7.17.20` | 9200 | Verify against current ccd-docker upstream before committing |
| `logstash` | `hmctspublic.azurecr.io/ccd/logstash:latest` | — | Ships rows from ccd-postgres into Elasticsearch |
| `ccd-definition-store-api` | `hmctspublic.azurecr.io/ccd/definition-store-api:latest` | 4451 | Receives the `libs/ccd-definition` import |
| `ccd-data-store-api` | `hmctspublic.azurecr.io/ccd/data-store-api:latest` | 4452 | Target of `createCase` / `submitEvent` |
| `service-auth-provider` | `hmctspublic.azurecr.io/rpe/service-auth-provider:latest` | 4502 | Target of `getS2sToken()` |
| `am-role-assignment-service` | `hmctspublic.azurecr.io/am/role-assignment-service:latest` | 4096 | Target of RAS read/write — verify Postgres backing requirement |
| `ccd-definition-importer` | `hmctspublic.azurecr.io/ccd/definition-importer:latest` | — | One-shot; uploads `./src/libs/ccd-definition` on first boot |

Env-var contracts across these services drift — pull the current shape from [`hmcts/ccd-docker`](https://github.com/hmcts/ccd-docker) upstream and update in one pass. Compose boot budget: ~60s for ES + CCD to settle, then `ccd-definition-importer` runs.

**Open question** to confirm at implementation time: whether `rse-idam-simulator` also stubs RAS, or whether the real `am-role-assignment-service` is required. If the simulator covers RAS, prefer that for faster boot.

Add `yarn deps:up && <wait-for-health>` smoke verification to README so engineers can confirm the stack is healthy before running the cms-template app.

### 5. Prisma-client middleware integration

One-line code change in `src/libs/prisma-client/middleware/prisma-client.ts`:

```diff
-import { resolveRolesForCase } from "#role-assignment-service";
+import { resolveRolesForCase } from "#ccd-client";
```

No behavioural change in the middleware — the function signature stays identical. Once the stub-replacement (Deliverable 3) lands, the middleware naturally starts producing the full union on `app.user_roles`.

## Out of scope

- **Wiring CCD client into page handlers** — tickets 6 (citizen application start: `createCase` on Draft), 8 (sponsor-selection: `assignCaseRole` + `submitEvent` on submit), 12 (caseworker review: `submitEvent` for approve/reject).
- **Wiring `assignCaseRole` into the citizen submit flow** — ticket 8 owns this; ticket 5 only ships the helper.
- **Retry / circuit-breaker policies** — keep clients thin.
- **ETag-based caching for RAS** — CCD does this; cms-template can defer until measured.
- **Per-request caching of `resolveRolesForCase`** — premature until profiled against the real RAS network call.
- **A dedicated system-user IDAM client-credentials helper** — ticket 5 uses the existing `libs/oidc/` token-acquisition machinery if it covers client_credentials; otherwise a small follow-up.

## Acceptance

- `yarn build:server`, `yarn test`, `yarn lint` pass with the new lib and S2S client in place.
- Unit tests for `s2s`, `ccd.test.ts`, `role-resolver.test.ts`, `role-writer.test.ts` all pass with `fetch` mocked.
- `yarn deps:up` brings up the full stack — Postgres, Redis, ccd-postgres, elasticsearch, logstash, ccd-definition-store-api, ccd-data-store-api, service-auth-provider, am-role-assignment-service, ccd-definition-importer, idam-simulator — healthy within ~60s.
- `ccd-definition-importer` uploads the revised `libs/ccd-definition/` on first boot; the CMS case type is queryable via `GET {ccd.definitionStoreUrl}/api/data/case-type/CMS`.
- A test harness can call `createCase(user, { firstName: "Alex", lastName: "Citizen", applicantEmail: "alex@example.com", dateSubmitted: ... })` against the local CCD, get back a numeric `caseRef`, and verify with `resolveRolesForCase(user.sub, ccdId)` that `[CREATOR]` was auto-assigned.
- `assignCaseRole(sponsorSub, ccdId, "[SPONSOR_1]", systemUserSub)` succeeds; subsequent `resolveRolesForCase(sponsorSub, ccdId)` returns `["[SPONSOR_1]"]`.
- `prismaClient()` middleware, with the lib live, populates `app.user_roles` with the full union. Manual integration check: a citizen who is `[CREATOR]` of a case reads their own `dateOfBirth` column (visible via the `[CREATOR]` grant in `column_role_access`); a different citizen with no case role reads `NULL`.
- `import ... from "#role-assignment-service"` no longer resolves anywhere in the codebase; all consumers use `#ccd-client`.

## Status

**Implemented (code), partial (local stack).** Commits:

| # | Commit | Subject |
|---|---|---|
| 1 | `eda11d5` | `libs/s2s/` — TOTP-signed S2S token client |
| 2 | `4e2309c` | `getSystemUserToken()` — IDAM password grant for system user |
| 3 | `43e5e88` | `libs/ccd-client/` — CCD + RAS read + RAS write |
| 4 | `607a361` | Session-cache case roles; refresh at login + on case writes |
| 5 | `d7885d6` | Retire `src/libs/role-assignment-service/` |
| 6 | `3ee0d71` | Revise `libs/ccd-definition/` to align with the Prisma state model |
| 7 | `d099925` | docker-compose: wire CCD + RAS + S2S services (partial — see STACK_NOTES.md) |

**What's done**: 63 unit tests across `libs/s2s/`, `libs/oidc/system-user/`, `libs/ccd-client/{ccd, role-resolver, role-writer, refresh-roles}` all pass with `fetch` mocked. Typecheck clean. The `prismaClient()` middleware now reads from the session-cached role map populated by `refreshAllCaseRoles(req)` at login (called from `/oauth2-callback`). The bracket convention (`CASEWORKER` vs `[CREATOR]`) is honoured end-to-end. CCD case-type JSON aligned with the Prisma state model.

**Architecture amendment vs SPEC §3.role-resolver.ts**: roles are session-cached, not fetched per request. `resolveRolesForCase()` is now overloaded — call with `(token, userId)` to get a `Record<caseId, string[]>` (used at login), or with `(token, userId, caseId)` to refresh one entry after a write. Both shapes wired through `libs/ccd-client/refresh-roles.ts` and called from `/oauth2-callback` (login) and the post-write lifecycle (tickets 6 / 8 / 12 wire these in).

**What's outstanding**: the `docker-compose.yml` stack is drafted but `ccd-{definition,data}-store-api` and `am-role-assignment-service` fail boot due to (a) an issuer-claim mismatch between rse-idam-simulator (`http://localhost:5062/o`) and the in-network call URL, and (b) a missing `app-insights-connection-string` secret file. Resolution paths documented in [`STACK_NOTES.md`](STACK_NOTES.md). The Postgres / ES / S2S / IDAM-simulator / am-role-assignment-database tier boots clean. Integration tests against the running stack are deferred until those two issues land.

The cms-template auth flow continues to work end-to-end against the existing IDAM simulator (the auth-spec E2E suite continues to pass). Routes that mount `prismaClient()` will silently see no case roles until RAS is reachable — `app.user_roles` carries only the user-type role until then.
