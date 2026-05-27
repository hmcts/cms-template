# Plan — Implement Ticket 3 (login flow + role/state guards + OIDC + XUI handoff)

## Context

Ticket 3 (`apps/dtsse/cms-template/docs/ticket-3/SPECIFICATION.md`) wires authentication, the two access-control middlewares the rest of the journeys depend on, and the XUI ↔ cms-template handoff from the [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys).

This plan was originally written to ship a stub IDAM picker. After the first pass, it was rewritten to wire a real OIDC client against the [`rse-idam-simulator`](https://github.com/hmcts/rse-cft-lib) so the integration matches what PCS does in production. The final shape is **five commits**: four for the original structure (session model, login page, guards, mount + E2E) plus one to replace the stub with real `openid-client` against the simulator.

## Design decisions (confirmed)

- **Real OIDC against IDAM.** The frontend runs its own `openid-client@6.8.4`. Locally the issuer is the `rse-idam-simulator` (`http://localhost:5062/o`); production swaps the issuer URL with no code change. PCS at `apps/pcs/pcs-frontend/src/main/modules/oidc/oidc.ts` is the reference implementation we modelled this on.
- **Simulator quirks we accommodate**:
  - The simulator stores users via `POST /testing-support/accounts` rather than env vars. `setupOidcClient()` seeds the three stub identities when the issuer is `localhost`.
  - The simulator returns the **email** as the OIDC `sub` claim (real IDAM uses a UUID). `validateExpectedSub` compares whatever XUI hands in against `req.user.sub`; the E2E test data uses email-as-sub.
  - The simulator advertises `end_session_endpoint` in its discovery doc but returns 404. `/logout` short-circuits to `/logged-out` directly when the issuer is localhost.
- **No `useStub` config flag.** Localhost-issuer detection in `oidc.ts` and `logout.ts` drives the simulator-specific behaviour. Production isn't `localhost` so the flag is unnecessary.
- **Guards mount via the `GET = [...guards, handler]` pattern**, not a `middleware` export — `@hmcts-cft/simple-router`'s `extractHandlers` ignores anything that isn't an HTTP-method name (`route-loader.ts:12-38`).
- **`validateExpectedSub` mounted globally**, not per-route, with `/login`, `/logout` and `/logged-out` exempt to avoid login loops.
- **`prismaClient()` reference→uuid lookup runs against the unscoped client** before `withCase` opens. Asymmetric with the rest of `withCase`'s callers (which pass uuids directly) but simpler than reshaping `withCase`'s signature.
- **Citizen application journey pages stay open in this ticket.** The SPEC's `requireCaseState("DRAFT")` mount on `(personal-details)`/`(experience)`/`(check-answers)` is intent for ticket 6 — those routes don't carry `:caseRef` today and ticket 6 reworks the journey onto the new schema. Ticket 3 only mounts `requireRole("citizen")` on the citizen pages.
- **Pages owned by later tickets are removed, not stubbed in-line.** The original first pass left the scaffold's `developer-application` library and the citizen/solicitor sub-journey, caseworker review and per-case view pages in place behind guards. A later cleanup commit removed all of them so ticket 3 ships only the URLs it actually owns: the index page (ticket 2), the auth pages, the OIDC callback, the XUI inbound dispatcher, the error templates, and the three "holding pages" (`/caseworker`, `/solicitor`, `/apply-to-join-hmcts/start`) that the callback redirects to. The holding pages render a placeholder pointing at the ticket that will build them out.

## Files to create / modify

### Session model + middleware — `apps/dtsse/cms-template/src/middleware/`

| Path | Action | Summary |
|---|---|---|
| `session-user.ts` | Create | `UserType`, `CmsUser` (with `sub`, `idamRoles`, `accessToken`, `idToken`, `refreshToken`, `orgId?`), `CmsSession` extending `Session` with `user?`, `returnTo?`, `oidcCodeVerifier?`, `oidcNonce?`, plus a deprecated `developerApplication?` blob for scaffold pages. `deriveUserType(idamRoles)` — solicitor takes precedence over caseworker because `caseworker-cms-solicitor` contains the caseworker substring. |
| `set-user.ts` | Create | `setUser()` factory returning a `RequestHandler` that copies `req.session.user` onto `req.user`. Module augmentation `Request.user?: CmsUser`. |
| `validate-expected-sub.ts` | Create | `validateExpectedSub()`. Skips `/login`, `/logout`, `/logged-out`. No `expected_sub` → next. Match → next. Mismatch → clear session, redirect to `/login?...` with the param stripped from `returnTo`. |
| `oidc.ts` | Create (commit 5) | `setupOidcClient()` runs `openid-client.discovery` against `config.idam.issuer` at boot. Localhost issuer → seed the three stub identities via `POST /testing-support/accounts`. `getOidcClient()` for lazy lookup in route handlers. |
| `require-role.ts` | Create | `requireRole(...allowed)`. Anon → 302 `/login?returnTo=...`. Wrong type → 403 + `_errors/forbidden`. |
| `require-case-state.ts` | Create | `requireCaseState(...states)`. Asserts `req.db` set. Reads `req.params.caseRef`, looks up the case, 404 / 409 / pass-through. |
| `prisma-client.ts` | Modify | Rename `req.params.caseId` → `req.params.caseRef`. Add unscoped `case.findUnique({ where: { reference }, select: { id: true } })` before opening `withCase`. |
| `cft-ui-component-lib.ts` | Modify | Switch from `session.user?.role` to `req.user?.idamRoles` / `req.user?.name`. |
| `stub-oidc.ts` | Delete | Replaced by `set-user.ts`. |

### Auth pages — `apps/dtsse/cms-template/src/pages/(shared)/`

| Path | Action | Summary |
|---|---|---|
| `(shared)/(login)/login.ts` | Create | `GET` validates `returnTo`, generates PKCE `code_verifier`/`code_challenge`, persists state on session via `session.save(...)`, redirects to IDAM `/o/authorize`. Exports `isSafeReturnTo()` for unit testing. |
| `(shared)/(logout)/logout.ts` | Create | `GET` + `POST`. Destroys session, redirects to IDAM `/o/endSession?id_token_hint=...&post_logout_redirect_uri=.../logged-out`. Short-circuits to `/logged-out` against the simulator. |
| `(shared)/(logged-out)/logged-out.ts`, `.njk` | Create | Post-logout confirmation page with a button back to `/`. EN+CY. |
| `(shared)/(oauth2-callback)/oauth2-callback.ts` | Create | OIDC authorization-code exchange (`/oauth2-callback`). Calls `client.authorizationCodeGrant` then `client.fetchUserInfo`. Derives `userType` via `deriveUserType()`. Persists `CmsUser` on session, clears PKCE state, redirects to `returnTo` or holding page. |

### XUI inbound deep-link router

| Path | Action | Summary |
|---|---|---|
| `src/pages/cases/[caseRef]/event/[eventId]/index.ts` | Create | `GET = [requireRole("solicitor", "caseworker"), handler]`. Switches on `eventId`: `ext:reviewApplication` → caseworker review URL, `ext:viewCase` → user-type case view, unknown → 404 + `_errors/unknown-event`. |

### Error templates

| Path | Action |
|---|---|
| `src/pages/_errors/forbidden.njk` | Create — HTTP 403 page (EN+CY). Underscore prefix marks the directory as templates-only (simple-router skips `_*`). |
| `src/pages/_errors/case-state-locked.njk` | Create — HTTP 409 page with `currentState`/`requiredStates` locals (EN+CY) |
| `src/pages/_errors/unknown-event.njk` | Create — HTTP 404 page with `eventId` local (EN+CY) |

All extend `_layouts/citizen.njk` and use flat locale keys (`{{ title }}`); `@hmcts-cft/express-govuk-starter`'s render interceptor flattens `{ en, cy }` into the chosen locale.

### XUI bridge helper

| Path | Action |
|---|---|
| `src/libs/xui-bridge/return-url.ts` | Create — `xuiCaseDetailsUrl(caseRef, xuiBaseUri)` |
| `src/libs/xui-bridge/return-url.test.ts` | Create |
| `src/libs/xui-bridge/index.ts` | Create — barrel re-export |

### Mounted guards on holding pages

Each handler is `export const GET = [...guards, handler]`. After the cleanup commit (#7), only the three holding pages T3 owns remain:

| Path | Guards |
|---|---|
| `(caseworker)/caseworker.ts` | `requireRole("caseworker")` |
| `(solicitor)/solicitor.ts` | `requireRole("solicitor")` |
| `(citizen)/apply-to-join-hmcts/(start)/start.ts` | `requireRole("citizen")` |

### App wiring

| Path | Action |
|---|---|
| `src/app.ts` | Replace `app.use(stubOidc())` with `app.use(setUser())` + `app.use(validateExpectedSub())`. Add `await setupOidcClient()` after `configureRedis`. |

### Config

| Path | Action |
|---|---|
| `config/default.json` | Add `idam.scope = "openid profile roles"`. Existing `idam.issuer`/`clientId`/`clientSecret`/`redirectUri` are now wired in by `oidc.ts`. |
| `config/custom-environment-variables.json` | Add `OIDC_SCOPE` mapping for `idam.scope`. |
| `docker-compose.yml` | Boot `hmctspublic.azurecr.io/hmcts/rse/rse-idam-simulator:latest` on port 5062 alongside Postgres + Redis. |
| `package.json` | Add `openid-client: 6.8.4`. |

### Tests

| Path | Action |
|---|---|
| `src/middleware/*.test.ts` | Colocated unit tests for each new middleware. |
| `src/pages/(shared)/(login)/login.test.ts` | Unit tests for `isSafeReturnTo`. |
| `src/pages/cases/[caseRef]/event/[eventId]/index.test.ts` | Unit tests for the XUI inbound dispatcher. |
| `test/integration/require-case-state.test.ts` | Three cases against a real Postgres via `withCase`. |
| `test/e2e/helpers/login.ts` | `signIn(page, email, returnTo?)` — fills the simulator's username/password form. |
| `test/e2e/tests/auth.spec.ts` | Nine scenarios driving the real OIDC handshake against the simulator. |
| `test/e2e/tests/{caseworker-review,citizen-onboarding,solicitor-case-list,solicitor-onboarding}.spec.ts` | First marked `test.skip` (they exercise the retired `developer-application` service), then deleted in the cleanup commit alongside the pages they cover. |

## Commits

1. **`c0aba09` Session model + setUser + validateExpectedSub + config** — `session-user.ts`, `set-user.ts`, `validate-expected-sub.ts`, `stub-jwt.ts` (later deleted), all colocated tests. Delete `stub-oidc.ts`. Wire `setUser()` + `validateExpectedSub()` in `app.ts`. Sweep `.id` → `.sub` across scaffold imports. Add `idam.webPublicUri`/`idam.useStub` to config (later removed in commit 5).
2. **`f0aafb2` Stub IDAM login, logout chain, xui-bridge helper** — first pass: a local user-picker form at `/auth/login`, stub logout chain to `/auth/stub-end-session`, the xui-bridge lib. All replaced in commit 5.
3. **`8923162` requireRole / requireCaseState guards + prismaClient param alignment** — guard middlewares + colocated tests, error templates, prisma-client rename `caseId` → `caseRef` with reference→uuid lookup, integration test.
4. **`f680c88` Mount guards across pages + XUI inbound router + E2E suite** — every existing page handler wrapped in guards, `src/pages/cases/[caseRef]/event/[eventId]/`, full E2E auth.spec.ts plus a `signIn` helper.
5. **`edb2247` Fix locale interpolation, expected_sub loop, E2E expectations** — templates switch from `{{ en.title }}` to flat `{{ title }}` to match the render interceptor's contract. `validateExpectedSub` exempts `/auth/*` to break a login loop. Holding page corrects to `/apply-to-join-hmcts/start`. Skipped scaffold E2E specs are marked accordingly.
6. **`c4aec11` Replace stub login with real OIDC against the IDAM simulator** — `oidc.ts` wires `openid-client@6.8.4` against `config.idam.issuer`. `/auth/login` becomes a PKCE-authorize redirect; `/oauth2/callback/index.ts` exchanges the code and fetches userinfo. Stub files (`stub-jwt`, `stub-users`, `stub-end-session`, the picker `login.njk`) and `idam.useStub` deleted. `docker-compose.yml` adds the `rse-idam-simulator` service. E2E `signIn` helper switched to fill the simulator's login form.
7. **Trim to T1-T3 scope** — delete every page and lib that's owned by a later ticket: `caseworker/case/*`, `caseworker/review-application/`, `solicitor/case/*`, `solicitor/apply-to-join-hmcts/*`, the citizen sub-journey directories, `src/libs/developer-application/`, `src/libs/ccd-client/`, and the four skipped scaffold E2E specs. The three holding pages (`/caseworker`, `/solicitor`, `/apply-to-join-hmcts/start`) become minimal placeholders. `developerApplication?` is dropped from `CmsSession`. `src/libs/ccd-definition/` (T5 fixtures) is kept.
8. **Promote auth middleware into libs** — move `setUser`, `requireRole`, `setupOidcClient`, `CmsUser`/`CmsSession`/`UserType` into `src/libs/oidc/` (guards under `libs/oidc/middleware/`). Move `validateExpectedSub` into `src/libs/xui-bridge/middleware/`. `src/middleware/` stays for true app-boot wiring only.
9. **Routing cleanup** — drop the `/auth/` URL prefix: `auth/login.ts` → `(shared)/(login)/login.ts` → `/login`, same for `/logout` and `/logged-out`. Rename `src/pages/errors/` → `_errors/` so simple-router treats it as templates-only (matching `_layouts/` and `_partials/`). `validateExpectedSub`'s prefix exemption becomes an explicit set: `{"/login","/logout","/logged-out"}`.
10. **Page-group restructure** — rename `(global)/` → `(shared)/` and move every cross-cutting page under it: `oauth2/callback/index.ts` → `(shared)/(oauth2-callback)/oauth2-callback.ts` (URL `/oauth2/callback` → `/oauth2-callback`, `idam.redirectUri` updated), `cases/` → `(shared)/cases/` (URL unchanged — path group is stripped). The two holding pages flip into the same `(name)/name.ts` convention: `caseworker/index.{ts,njk}` → `(caseworker)/caseworker.{ts,njk}`, `solicitor/index.ts` + `solicitor-case-list.njk` → `(solicitor)/solicitor.{ts,njk}`.

## Reusable existing patterns

- **`@hmcts-cft/simple-router` handler arrays** — `route-loader.ts:42-49` accepts `RequestHandler | RequestHandler[]`. Guards prepended into the array is the supported shape.
- **PCS's OIDC client** — `apps/pcs/pcs-frontend/src/main/modules/oidc/oidc.ts` is the reference implementation. We diverge by keeping the OIDC client setup as a small functional module rather than a class.
- **Local lib folders** — `src/libs/role-assignment-service/` is a folder of TypeScript files (not a workspace package). `src/libs/xui-bridge/` follows the same shape.
- **Express middleware factory shape** — `src/middleware/prisma-client.ts:33-60` is the canonical example. Every new middleware in this ticket follows the same factory-returns-handler shape.
- **`req` augmentation** — `src/middleware/prisma-client.ts:7-14` declares `Request.db`. `set-user.ts` follows the same `declare module "express-serve-static-core"` pattern to add `Request.user`.

## Verification

From `apps/dtsse/cms-template/` with the docker stack up (`yarn deps:up`):

```bash
yarn install
yarn db:bootstrap                     # ticket-1 substrate
yarn db:migrate:dev
yarn lint                             # biome — 1 pre-existing warning in cft-ui-component-lib
yarn test                             # 9 files, 34 unit tests
yarn test:integration                 # 2 files, 12 tests (require-case-state + db-access)
yarn test:e2e                         # auth.spec.ts only — 9 tests
```

End-to-end auth flow (manual smoke):

```
GET /caseworker
  → 302 /login?returnTo=%2Fcaseworker
GET /login
  → 302 http://localhost:5062/o/authorize?... (PKCE + nonce)
GET /o/authorize
  → 302 http://localhost:5062/login?... (simulator's own login form)
POST http://localhost:5062/login (username=hr@dev.local, password=password)
  → 302 http://localhost:3209/oauth2-callback?code=...
GET /oauth2-callback
  → 302 /caseworker (session populated with real IDAM tokens)
```
