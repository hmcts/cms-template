# Plan — Implement Ticket 3 (login flow + role/state guards + XUI handoff)

## Context

Ticket 3 (`apps/dtsse/cms-template/docs/ticket-3/SPECIFICATION.md`) wires authentication, the two access-control middlewares the rest of the journeys depend on, and the XUI ↔ cms-template handoff shape from the [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys).

The repo today has `stubOidc()` (auto-signs the user in by URL prefix), a `prismaClient()` middleware that reads the wrong param name (`caseId` instead of `caseRef`), and a `CmsUser` shape that doesn't carry the IDAM `sub` or any tokens. Every existing solicitor/caseworker/citizen page works anonymously because of the stubOidc auto-signin — there are no guards anywhere.

This plan replaces `stubOidc()` with `setUser()` + a stub IDAM login, adds three middlewares (`requireRole`, `requireCaseState`, `validateExpectedSub`), aligns `prismaClient()`'s param name, adds the inbound `/cases/[caseRef]/event/[eventId]` deep-link router and the logout chain, and mounts the guards on every existing page.

## Design decisions (confirmed)

- **No XUI session/cookie reuse.** Each decentralised frontend runs its own OIDC client. SSO is at the IDAM browser-session layer. cms-template models this with a stub IDAM that issues unsigned JWTs (`alg: none`) carrying `sub`/`roles`/`exp`. Replacing the stub with a real OIDC client is production wiring, out of scope.
- **Guards mount via the `GET = [...guards, handler]` pattern**, not a `middleware` export — `@hmcts-cft/simple-router`'s `extractHandlers` ignores anything that isn't an HTTP-method name (`route-loader.ts:12-38`).
- **`validateExpectedSub` mounted globally**, not per-route — covers any URL XUI might deep-link into. No-op when the param is absent; clears the session + redirects to login on mismatch.
- **`prismaClient()` reference→uuid lookup runs against the unscoped client**, before `withCase` opens. The lookup returns the uuid only; downstream RLS enforces access. Asymmetric with the rest of `withCase`'s callers (which pass uuids directly) but simpler than reshaping `withCase`'s signature.
- **Stub end-session route mode**. With `idam.useStub = true` (default outside production) both the citizen `o/endSession` and professional `${xuiBaseUri}/auth/logout` URLs are rewritten to a local `/auth/stub-end-session`. Production sets `useStub = false` and the URLs point at the real services.
- **Citizen application journey pages stay open in this ticket.** The SPEC's `requireCaseState("DRAFT")` mount on `(personal-details)`/`(experience)`/`(check-answers)` is intent for ticket 6 — those routes don't carry `:caseRef` today and ticket 6 reworks the journey onto the new schema. Ticket 3 only mounts `requireRole("citizen")` on the citizen pages.
- **Existing `developer-application` library calls in solicitor/caseworker index pages are left alone.** Their TODOs flag a tickets-9/10/11 rewrite onto `withCase`/`req.db`. Ticket 3 just adds guards above them.
- **Four commits.** Session model + setUser; auth pages + logout + xui-bridge helper; guards + error templates + prismaClient alignment; XUI inbound + mount-guards-on-pages + e2e tests. Each independently reviewable.

## Files to create / modify

### Session model + middleware — `apps/dtsse/cms-template/src/middleware/`

| Path | Action | Summary |
|---|---|---|
| `session-user.ts` | Create | Exports `UserType` union, `CmsUser` (with `sub`, `idamRoles`, `accessToken`, `idToken`, `refreshToken`, `orgId?`), `CmsSession` extending `Session` with `user?`, `returnTo?`. Exports `deriveUserType(idamRoles)` (solicitor takes precedence over caseworker because `caseworker-cms-solicitor` contains the caseworker substring). Throws on unsupported roles. |
| `session-user.test.ts` | Create | Truth-table tests for `deriveUserType`, including the solicitor-precedence case. |
| `set-user.ts` | Create | `setUser()` factory returning a `RequestHandler` that copies `req.session.user` onto `req.user`. Always `next()`. Module augmentation `declare module "express-serve-static-core" { interface Request { user?: CmsUser } }`. |
| `set-user.test.ts` | Create | Two cases: session absent → no `req.user`; session present → `req.user` populated and reference-equal. |
| `stub-oidc.ts` | Delete | Replaced by `set-user.ts` + `src/pages/auth/login.ts`. `CmsUser`/`CmsSession` move to `session-user.ts` (with the new shape). |
| `validate-expected-sub.ts` | Create | `validateExpectedSub()` factory. Reads `req.query.expected_sub` (string \| string[] → coerce to first). No param → `next()`. Match `req.user?.sub` → `next()`. Else: `delete (req.session as CmsSession).user`, then `res.redirect(302, "/auth/login?" + qs({ returnTo: stripQuery(req.originalUrl, "expected_sub"), expected_sub }))`. |
| `validate-expected-sub.test.ts` | Create | Four cases: no param → next; match → next; mismatch (signed in as other) → session cleared, 302; no session, param present → 302 (no session to clear). |
| `require-role.ts` | Create | `requireRole(...allowed: UserType[]): RequestHandler`. Anon → `302 /auth/login?returnTo=<encoded originalUrl>`. Wrong type → `res.status(403).render("errors/forbidden")`. Else `next()`. |
| `require-role.test.ts` | Create | Five cases: anon → redirect; wrong type → 403 render; correct type → next; mixed allowed list → next when matches; allowed-list ordering. |
| `require-case-state.ts` | Create | `requireCaseState(...states: CaseState[]): RequestHandler`. If `req.db` undefined → `next(new Error("requireCaseState must run after prismaClient()"))`. Else fetch `case.findUnique({ where: { reference: caseRef }, select: { state: true } })`. Null → 404. State mismatch → `res.status(409).render("errors/case-state-locked", { currentState, requiredStates })`. Else `next()`. |
| `require-case-state.test.ts` | Create | Four cases: no `req.db` → error; no case → 404; wrong state → 409 render with correct locals; correct state → next. `req.db.case.findUnique` mocked. |
| `prisma-client.ts` | Modify | Rename `req.params.caseId` → `req.params.caseRef`. Add a reference→uuid lookup via `app.locals.unscopedDb.case.findUnique({ where: { reference: caseRef }, select: { id: true } })` before opening `withCase`. Unknown reference → `next()` without setting `req.db`. Update docstring noting the unscoped pre-lookup is intentional and harmless (the lookup returns only the uuid; RLS still enforces every read/write inside `withCase`). |

### Auth pages — `apps/dtsse/cms-template/src/pages/auth/`

| Path | Action | Summary |
|---|---|---|
| `login.ts` | Create | `GET` renders `auth/login.njk` with `{ users: filterStubsBySub(req.query.expected_sub), returnTo, expected_sub }`. `POST` validates `returnTo` (must start with `/`, no `//`, no scheme), looks up the stub user by `email`, sets `req.session.user = stubUser`, redirects to `returnTo` (if valid) or the userType's holding page (`citizen → /apply-to-join-hmcts`, `solicitor → /solicitor`, `caseworker → /caseworker`). Uses the `GET = [handler]` / `POST = [handler]` shape — no guards (this is the login itself). |
| `login.njk` | Create | GOV.UK form. Heading "Sign in"; one `govukButton` per stub user labelled with their name and role (e.g. "Sign in as Riley Recruiter (solicitor)"). Hidden inputs `returnTo`, `expected_sub`. EN+CY copy. |
| `login.test.ts` | Create | Six cases: GET renders with full user list (no expected_sub); GET filters when expected_sub set; POST with `returnTo=/foo` redirects there; POST with `returnTo=//evil.com` falls back to holding page; POST with unknown email → 400; POST with citizen email → 302 `/apply-to-join-hmcts`. |
| `logout.ts` | Create | `POST` reads `req.user?.userType` and `req.user?.idToken` before destroying the session. Citizen → 302 `${idamWebPublicUri}/o/endSession?id_token_hint=<idToken>&post_logout_redirect_uri=<base>/auth/logged-out`. Solicitor/caseworker → 302 `${xuiBaseUri}/auth/logout`. If `idam.useStub` is true, both targets are rewritten to `/auth/stub-end-session`. No guard on the route — calling logout while anonymous redirects straight to the post-logout page. |
| `logout.test.ts` | Create | Four cases: citizen with stub off → IDAM endSession URL with `id_token_hint`; citizen with stub on → `/auth/stub-end-session`; caseworker with stub off → XUI logout URL; caseworker with stub on → `/auth/stub-end-session`. All assert session destroyed before redirect. |
| `logged-out.ts` | Create | `GET` renders `auth/logged-out.njk`. No data. No guard. |
| `logged-out.njk` | Create | Single-page confirmation: heading "You have been signed out", `govukButton` link to `/`. EN+CY. |
| `stub-end-session.ts` | Create | `GET` redirects to `/auth/logged-out`. Mounted only when `idam.useStub` is true; in production the route still exists but never receives traffic. |
| `stub-jwt.ts` | Create | Helper `stubJwt(sub: string, roles: string[]): string`. Emits an unsigned JWT: base64url of `{"alg":"none","typ":"JWT"}` + `.` + base64url of `{sub,roles,iat,exp:iat+3600}` + `.` (empty signature). Used by the stub user table in `login.ts`. |
| `stub-jwt.test.ts` | Create | Asserts the emitted token decodes (via `jose.decodeJwt`) back to the expected `sub`/`roles`/`exp`. |

### XUI inbound deep-link router — `apps/dtsse/cms-template/src/pages/cases/[caseRef]/event/[eventId]/`

| Path | Action | Summary |
|---|---|---|
| `index.ts` | Create | `GET = [requireRole("solicitor", "caseworker"), handler]`. Handler switches on `req.params.eventId`: `"ext:reviewApplication"` → `302 /caseworker/case/<caseRef>/review-application`; `"ext:viewCase"` → `302 /<userType>/case/<caseRef>`; default → `res.status(404).render("errors/unknown-event", { eventId })`. |
| `index.test.ts` | Create | Three cases: known event id for caseworker → 302 to caseworker page; known event id for solicitor (viewCase) → 302 to solicitor page; unknown event id → 404 render. `requireRole` mocked to call `next()`. |

### Error templates — `apps/dtsse/cms-template/src/pages/errors/`

| Path | Action | Summary |
|---|---|---|
| `forbidden.njk` | Create | Extends `_layouts/citizen.njk`. h1 "You do not have permission to view this page". EN+CY. Links to `/` and `POST /auth/logout` (form button). |
| `case-state-locked.njk` | Create | Same layout. h1 "This case cannot be changed right now". Locals `currentState`, `requiredStates` rendered in body. EN+CY. |
| `unknown-event.njk` | Create | Same layout. h1 "We don't recognise this action". Locals `eventId`. Link back to `/`. EN+CY. |

### XUI bridge helper — `apps/dtsse/cms-template/src/libs/xui-bridge/`

| Path | Action | Summary |
|---|---|---|
| `package.json` | Create | `name: "@hmcts-cft/xui-bridge"`, `type: "module"`. Modelled on `libs/role-assignment-service/`. No runtime deps. |
| `tsconfig.json` | Create | Clone of `libs/role-assignment-service/tsconfig.json`. |
| `src/return-url.ts` | Create | `xuiCaseDetailsUrl(caseRef: string, xuiBaseUri: string): string` → `${xuiBaseUri}/cases/case-details/${caseRef}`. Pure function — `xuiBaseUri` passed in, not read from `config` (keeps the lib testable without config). |
| `src/return-url.test.ts` | Create | Round-trip assertion. |
| `src/index.ts` | Create | Re-exports `xuiCaseDetailsUrl`. |

### Existing page guards — `apps/dtsse/cms-template/src/pages/`

Each entry below converts a `GET`/`POST` handler from a function to a `[...guards, handler]` array. Bodies unchanged unless noted.

| Path | Guards added |
|---|---|
| `caseworker/index.ts` | `requireRole("caseworker")` |
| `caseworker/case/[caseRef]/index.ts` | `requireRole("caseworker")`, `prismaClient()` |
| `caseworker/review-application/review-application.ts` | `requireRole("caseworker")`, `prismaClient()`, `requireCaseState("AWAITING_REVIEW")` |
| `solicitor/index.ts` | `requireRole("solicitor")` |
| `solicitor/case/[caseRef]/index.ts` | `requireRole("solicitor")`, `prismaClient()` |
| `solicitor/apply-to-join-hmcts/(start)/index.ts`, `(personal-details)/*`, `(experience)/*`, `(check-answers)/*` | `requireRole("solicitor")` (no `requireCaseState` yet — these routes don't carry `:caseRef` until ticket 9 reworks them) |
| `(citizen)/apply-to-join-hmcts/(start)/index.ts` | `requireRole("citizen")` |
| `(citizen)/apply-to-join-hmcts/(personal-details)/*`, `(experience)/*`, `(check-answers)/*`, `(confirmation)/*` | `requireRole("citizen")` (ticket 6 adds `prismaClient()` + `requireCaseState("DRAFT")` when these routes gain `:caseRef`) |
| `index.ts`, `(global)/*` | unchanged — no guards |

### App wiring — `apps/dtsse/cms-template/src/`

| Path | Action | Summary |
|---|---|---|
| `app.ts` | Modify | Replace `app.use(stubOidc());` with `app.use(setUser());` + `app.use(validateExpectedSub());` (in that order, after `configureRedis`, before `configureCftUiComponentLib`). Delete the `stubOidc` import. |
| `middleware/cft-ui-component-lib.ts` | Modify (only if needed) | If it currently reads `req.session.user`, switch to `req.user`. (Verify when implementing — if it doesn't touch user, leave alone.) |

### Config — `apps/dtsse/cms-template/config/`

| Path | Action | Summary |
|---|---|---|
| `default.json` | Modify | Add `"idam.webPublicUri": "https://idam-web-public.aat.platform.hmcts.net"` and `"idam.useStub": true`. Existing `idam.issuer`/`clientId`/`clientSecret`/`redirectUri` left alone (will be wired by the production OIDC client when it lands). |
| `custom-environment-variables.json` | Modify | Map `IDAM_WEB_PUBLIC_URI` → `idam.webPublicUri`, `IDAM_USE_STUB` → `idam.useStub`. |
| `dev.json` | Modify (if exists) | `"idam.useStub": true` (explicit). |

### Tests — `apps/dtsse/cms-template/test/`

| Path | Action | Summary |
|---|---|---|
| `integration/require-case-state.integration.test.ts` | Create | Three cases against the docker Postgres: seed case in DRAFT, hit a `requireCaseState("DRAFT")`-guarded route as a caseworker → 200; advance to AWAITING_SPONSOR → 409; anonymous → 302 `/auth/login`. Reuses the ticket-1 integration harness for DB setup. |
| `e2e/auth.spec.ts` | Create | Four Playwright scenarios: (a) anonymous → guarded citizen page → stub login → holding page → user name in header; (b) same for solicitor; (c) same for caseworker; (d) XUI handoff: cold-visit `/cases/case-001/event/ext:reviewApplication?expected_sub=u-hr-1` → bounced to login → pick matching stub → land on review page. Plus one mismatch scenario: signed in as `u-hr-1`, hit same URL with `expected_sub=u-recruiter-1` → session cleared + bounced to login. |

## Implementation steps (commit boundaries)

1. **Session user model + setUser middleware + config additions** — `session-user.ts`, `set-user.ts`, their tests; `validate-expected-sub.ts` + test; `stub-jwt.ts` + test; delete `stub-oidc.ts`; add `idam.webPublicUri`/`idam.useStub` to config; wire `setUser()` + `validateExpectedSub()` into `app.ts` in place of `stubOidc()`. After this commit, the app boots with no user signed in (path-inference removed) and no login route exists yet — existing protected pages will read `req.user === undefined`. That's expected and gets fixed in commit 2.

2. **Stub IDAM login + logout chain + xui-bridge helper** — `pages/auth/login.{ts,njk}`, `pages/auth/logout.ts`, `pages/auth/logged-out.{ts,njk}`, `pages/auth/stub-end-session.ts`, all colocated tests; `libs/xui-bridge/` workspace lib (modelled on `libs/role-assignment-service/`). After this commit, an engineer can manually visit `/auth/login`, pick a user, and have a session.

3. **Guards + error templates + prismaClient param alignment** — `require-role.{ts,test.ts}`, `require-case-state.{ts,test.ts}`, `pages/errors/*.njk`; rename `req.params.caseId` → `req.params.caseRef` in `prisma-client.ts` and add the unscoped reference→uuid lookup. Integration test `test/integration/require-case-state.integration.test.ts` lands here. After this commit, the middlewares exist and are independently tested but no page consumes them yet.

4. **XUI inbound + mount guards on existing pages + e2e tests** — `pages/cases/[caseRef]/event/[eventId]/{index.ts,index.test.ts}`; convert every page listed in the "Existing page guards" table from `export const GET = handler` to `export const GET = [...guards, handler]`; add `test/e2e/auth.spec.ts`. After this commit, every page enforces its declared access policy and the four E2E scenarios pass.

## Reusable existing patterns

- **`@hmcts-cft/simple-router` handler arrays** — `route-loader.ts:42-49` accepts `RequestHandler` or `RequestHandler[]`. Guards prepended into the array is the supported shape.
- **Workspace lib build** — `libs/role-assignment-service/` is the simplest template for `libs/xui-bridge/` (single file, no build deps beyond TS).
- **Express middleware factory shape** — `src/middleware/prisma-client.ts:33-60` (`prismaClient()` returning a `RequestHandler`) is the canonical example. Every new middleware in this ticket follows the same factory-returns-handler shape.
- **`req` augmentation** — `src/middleware/prisma-client.ts:7-14` declares `Request.db`. `set-user.ts` follows the same `declare module "express-serve-static-core"` pattern to add `Request.user`.
- **Page render pattern with EN+CY locals** — `src/pages/index.ts` shows the `{ en, cy }` shape every new template in this ticket follows.
- **Test mocking of Prisma** — `apps/dtsse/cms-template/src/libs/prisma-db-access-generator/src/emit-sql.test.ts` for the in-process pattern; backend rule from `apps/dtsse/expressjs-monorepo-template/.claude/rules/backend.md` for Vitest mock setup.

## Verification

From `apps/dtsse/cms-template/` on a clean checkout, after all four commits:

```bash
yarn install
yarn deps:up                          # postgres, redis, ccd stack
yarn db:bootstrap                     # ticket-1 substrate
yarn db:migrate:dev
yarn lint                             # biome clean
yarn test                             # unit suites (no DB)
yarn test:integration                 # integration suite, including require-case-state
yarn test:e2e                         # auth.spec.ts: four happy paths + mismatch

# Manual smoke
yarn dev
curl -i http://localhost:3209/caseworker          # → 302 /auth/login?returnTo=%2Fcaseworker
curl -i http://localhost:3209/solicitor           # → 302 /auth/login?returnTo=%2Fsolicitor
curl -i http://localhost:3209/                    # → 200
curl -i 'http://localhost:3209/cases/x/event/ext:viewCase?expected_sub=u-hr-1'
                                                  # → 302 /auth/login?...&expected_sub=u-hr-1
```

All commands exit 0; `git status` is clean → acceptance met.
