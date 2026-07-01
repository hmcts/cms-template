# Ticket 5 — CCD case-type, CCD client, S2S, and RAS integration

Lands the centralised-view and case-access plumbing — the CCD proxy case (mirroring the local case for cross-system visibility) and the Role Assignment Service integration that completes gate 2 of the access-control model. After this ticket, `resolveRolesForCase` returns real bracketed case-role names, the `prismaClient()` middleware's `app.user_roles` carries the full union (user-type role + case roles), gate 3's RLS policies have something to filter on, and tickets 6 / 8 / 9 / 12 can wire the CCD client into the actual user journeys.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) (§ "Case storage and synchronisation", § "Access control", Tickets line 143), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) (three-gate model, gate 2), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md) (what RLS consumes), [`../ticket-4/SPECIFICATION.md`](../ticket-4/SPECIFICATION.md) (the `prismaClient()` middleware that calls `resolveRolesForCase`). External: [`apps/ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/v2/external/controller/CaseController.java`](../../../../ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/v2/external/controller/CaseController.java), [`apps/am/am-role-assignment-service/`](../../../../am/am-role-assignment-service/), [`platops/cnp-api-docs/docs/specs/ccd-data-store-api.v2_external.json`](../../../../../platops/cnp-api-docs/docs/specs/ccd-data-store-api.v2_external.json), [`platops/cnp-api-docs/docs/specs/am-role-assignment-service.json`](../../../../../platops/cnp-api-docs/docs/specs/am-role-assignment-service.json). Node patterns to mirror: [`apps/pcs/pcs-api/src/e2eTest/utils/actions/custom-actions/createCaseAPI.action.ts`](../../../../pcs/pcs-api/src/e2eTest/utils/actions/custom-actions/createCaseAPI.action.ts) (CCD), [`apps/xui/rpx-xui-webapp/api/roleAccess/roleAssignmentService.ts`](../../../../xui/rpx-xui-webapp/api/roleAccess/roleAssignmentService.ts) (RAS). Java reference for the canonical RAS query shape: [`apps/ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/data/casedataaccesscontrol/RoleAssignmentQuery.java`](../../../../ccd/ccd-data-store-api/src/main/java/uk/gov/hmcts/ccd/data/casedataaccesscontrol/RoleAssignmentQuery.java).

## Goal

After this ticket:

- The citizen / solicitor "start application" step calls `createCase()`, which returns a `caseRef` (stored on the local `Case.ccdRef`); CCD auto-assigns `[CREATOR]` to the user in RAS as a side-effect.
- State transitions on the local case (`DRAFT → AWAITING_SPONSOR → AWAITING_REVIEW → APPROVED|REJECTED`) are mirrored into the CCD proxy case via `submitEvent()`. Only the `CcdCaseView` fields go over the wire; rich data stays in local Postgres.
- `resolveRolesForCase(userId, caseId)` is no longer a stub. It returns bracketed case-role names (`[CREATOR]`, `[SPONSOR_1]`, `[SPONSOR_2]`) from RAS. The `prismaClient()` middleware passes them into `app.user_roles`, completing gate 3.
- `assignCaseRole(userId, caseId, role)` is available for the sponsor-selection step (ticket 8) to assign `[SPONSOR_1]` / `[SPONSOR_2]` via CCD's `POST /case-users`.
- `yarn deps:up` brings a complete local CCD + RAS + S2S stack alongside the existing Postgres / Redis / IDAM-simulator.

## Design context

**Why one lib for CCD + RAS.** CCD ops and RAS case-role assignments are tightly coupled in practice: same auth (Bearer + S2S), same case-id key, same lifecycle (`[CREATOR]` lands in RAS as a side-effect of CCD case creation), same operational unit when a case progresses. They live in `src/libs/ccd-client/`. The existing `src/libs/role-assignment-service/` and its `#role-assignment-service` subpath import are retired by this ticket.

**Role naming.** Already settled by `ACCESS_CONTROL.md`. User-type roles in `SCREAMING_SNAKE` (`CASEWORKER`); case roles bracket-wrapped (`[CREATOR]`, `[SPONSOR_1]`). The database treats both as opaque strings; the textual convention exists for code-review legibility and audit-log greppability.

**State names.** Prisma's `CaseState` enum is canonical: `DRAFT`, `AWAITING_SPONSOR`, `AWAITING_REVIEW`, `APPROVED`, `REJECTED`. CCD's `State.json` uses PascalCase per CCD convention: `Draft`, `AwaitingSponsor`, `AwaitingReview`, `Approved`, `Rejected`. The mapping lives in `libs/ccd-client/`. The current `libs/ccd-definition/State.json` (`Submitted` / `UnderReview`) is **revised** to match.

**System credentials.** `assignCaseRole` from a citizen request can't elevate-assign roles to a third-party sponsor. The cms-template needs a system caseworker user (config: `idam.systemUserSub`, `idam.systemUserPassword`) whose IDAM token authorises the CCD `/case-users` call. The token is acquired via `libs/oidc/system-user.ts` (resource-owner password grant). The user is seeded with `caseworker-cms` because RAS's own validation feign-calls CCD `/cases/{id}` as this user, and that read needs CMS case-type authorisation.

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

Map `roleName` over `roleAssignmentResponse[]`; return `string[]`. Values are already bracket-wrapped by RAS convention (`[CREATOR]`, `[SPONSOR_1]`, …). The query endpoint returns only LIVE assignments and does **not** echo a `status` field on them, so there's no status filter (an earlier draft filtered on `status === "LIVE"` and discarded everything).

#### `role-writer.ts` — case-role write via CCD

`assignCaseRole(userId: string, caseId: string, role: string): Promise<void>` — assigns `[SPONSOR_1]` / `[SPONSOR_2]` to the chosen sponsor accounts.

**Writes go through CCD, not RAS directly.** RAS's Drools rules only approve case-role *creation* from the S2S identities `ccd_data` and `aac_manage_case_assignment` — a direct `POST /am/role-assignments` from `cms_template` is rejected (422 `reject_unapproved_create_role_assignments`). CCD's `POST /case-users` endpoint forwards to RAS using CCD's own `ccd_data` identity, which the rules accept. This is the same path AAC and XUI use.

```
POST {config.ccd.dataStoreUrl}/case-users
body: { case_users: [{ case_id: caseId,
                       user_id: userId,
                       case_role: role }] }
headers: Authorization: Bearer <system-user IDAM token>
         ServiceAuthorization: Bearer <getS2sToken()>
```

The IDAM token is the system user's (`config.idam.systemUserSub`), acquired via `libs/oidc/system-user.ts` (resource-owner password grant). A citizen can't assign roles to a third-party sponsor.

Two gates had to be opened for this to work locally (see [`STACK_NOTES.md`](STACK_NOTES.md) Mechanisms 4 & 5):

- **CCD's caller allow-list.** CCD gates `/case-users` on `CCD_S2S_AUTHORISED_SERVICES_CASE_USER_ROLES` (default `aac_manage_case_assignment`). We add `cms_template` to it — a config/env change, the intended extension point.
- **RAS's role catalogue.** RAS validates the requested role against a baked-in catalogue (`roleconfig/role_*.json` inside its jar). `[CREATOR]` is a universal CCD role and passes; `[SPONSOR_1]`/`[SPONSOR_2]` are project-invented and aren't in any catalogue, so RAS rejects them at the pattern-validation stage. We inject a `role_dtsse.json` into the RAS image (`.docker/ras-roleconfig/`). This is local-only; the production-correct equivalent is a `role_dtsse.json` PR into `am-role-assignment-service` (same as `role_civil.json` etc), out of scope here.

`[CREATOR]` is **not** assigned here — CCD auto-assigns it to the case owner at `createCase` time.

Idempotent on CCD's side: it filters out already-existing (case, user, role) assignments before forwarding to RAS.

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
- `role-writer.test.ts` — `POST /case-users` payload shape; system-user + S2S auth headers; `CcdClientError` on non-2xx.

Plus `test/integration/ccd-client.test.ts` against the running stack: `createCase` → `submitEvent` → CCD auto-`[CREATOR]` is queryable → `assignCaseRole([SPONSOR_1])` → the sponsor's `resolveRolesForCase` returns `[SPONSOR_1]`.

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
| `service-auth-provider` | in-process Node stub (`.docker/s2s-stub/`) | 4502 | Target of `getS2sToken()`; real image's `MICROSERVICE_KEYS_*` contract was unworkable — see STACK_NOTES Mechanism 2 |
| `am-role-assignment-service` | derived from `hmctspublic.azurecr.io/am/role-assignment-service:latest` (`.docker/ras-roleconfig/`) | 4096 | RAS read + CCD-mediated write; derived image adds `role_dtsse.json` (STACK_NOTES Mechanism 5); own Postgres on 5451 |
| `am-role-assignment-database` | `postgres:14-alpine` | 5451 | RAS's own schema (Flyway-managed) |

Env-var contracts across these services drift — pull the current shape from [`hmcts/ccd-docker`](https://github.com/hmcts/ccd-docker) upstream and update in one pass. Compose boot budget: ~60-90s for ES + CCD to settle.

**Resolved**: `rse-idam-simulator` does not stub RAS; the real `am-role-assignment-service` runs with its own Postgres (`am-role-assignment-database`, port 5451). Case-type import runs via `scripts/import-ccd-definition.sh` rather than the `ccd-definition-importer` image (which wants xlsx/URLs, not our JSON) — see STACK_NOTES.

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
- `assignCaseRole(sponsorSub, ccdId, "[SPONSOR_1]")` succeeds; subsequent `resolveRolesForCase(sponsorToken, sponsorSub, ccdId)` returns `["[SPONSOR_1]"]`.
- `prismaClient()` middleware, with the lib live, populates `app.user_roles` with the full union. Manual integration check: a citizen who is `[CREATOR]` of a case reads their own `dateOfBirth` column (visible via the `[CREATOR]` grant in `column_role_access`); a different citizen with no case role reads `NULL`.
- `import ... from "#role-assignment-service"` no longer resolves anywhere in the codebase; all consumers use `#ccd-client`.

## Status

**Implemented.** The full local stack boots healthy via `yarn deps:up` and the end-to-end role round-trip works.

**What's done**: 63 unit tests (`libs/s2s/`, `libs/oidc/system-user/`, `libs/ccd-client/{ccd, role-resolver, role-writer, refresh-roles}`) pass with `fetch` mocked, plus 3 integration tests against the running stack (`test/integration/ccd-client.test.ts`). Typecheck and lint clean. `prismaClient()` reads from the session-cached role map populated by `refreshAllCaseRoles(req)` at login. The bracket convention (`CASEWORKER` vs `[CREATOR]`) is honoured end-to-end. CCD case-type JSON aligned with the Prisma state model.

**Architecture amendment 1 — session-cached roles (vs SPEC §3.role-resolver.ts).** Roles are session-cached, not fetched per request. `resolveRolesForCase()` is overloaded — `(token, userId)` returns a `Record<caseId, string[]>` (used at login); `(token, userId, caseId)` refreshes one entry after a write. Both wired through `libs/ccd-client/refresh-roles.ts`, called from `/oauth2-callback` (login) and the post-write lifecycle (tickets 6 / 8 / 12 wire these in).

**Architecture amendment 2 — case-role writes go through CCD, not RAS (vs SPEC §3.role-writer.ts).** RAS's Drools rules reject case-role creation from `cms_template`; only `ccd_data` / `aac_manage_case_assignment` are accepted. `assignCaseRole` therefore calls CCD's `POST /case-users`, which forwards to RAS as `ccd_data`. Two local enablers were needed (see [`STACK_NOTES.md`](STACK_NOTES.md) Mechanisms 4 & 5):

- `cms_template` added to `CCD_S2S_AUTHORISED_SERVICES_CASE_USER_ROLES` (CCD's caller allow-list).
- `role_dtsse.json` (defining `[SPONSOR_1]`/`[SPONSOR_2]`) injected into the RAS image via `.docker/ras-roleconfig/`, because RAS validates requested roles against a catalogue baked into its jar. Local-only; the production equivalent is a PR into `am-role-assignment-service`.

The earlier direct-RAS-write attempt (`POST /am/role-assignments` from `cms_template`, then a direct RAS-Postgres insert) is fully retired — no `pg` dependency, no `ras.databaseUrl`, no `ras-bootstrap` sidecar.

The cms-template auth flow continues to work end-to-end against the IDAM simulator (the auth-spec E2E suite continues to pass).
