# Ticket 3 — Login flow, user middleware, role and case-state guards, XUI handoff

Wire authentication, the two access-control middlewares the rest of the journeys depend on, and the XUI ↔ cms-template handoff shape from the [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys). After this ticket the application has:

- a real OIDC authorization-code flow with PKCE against IDAM (the [`rse-idam-simulator`](https://github.com/hmcts/rse-cft-lib) locally, real IDAM in deployed environments),
- a typed `req.user` populated from the OIDC userinfo response,
- two declarative guards (`requireRole`, `requireCaseState`) that every handler can opt into,
- `expected_sub` validation on inbound deep-links from XUI,
- a logout chain that destroys the local session and calls `/o/endSession`.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) § "User journey overview" and § "Roles". [`../ticket-1/SPECIFICATION.md`](../ticket-1/SPECIFICATION.md) for the scoped client / `req.db` substrate this ticket layers onto. The [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys) for the XUI integration shape. PCS's [`apps/pcs/pcs-frontend/src/main/modules/oidc/oidc.ts`](../../../../pcs/pcs-frontend/src/main/modules/oidc/oidc.ts) as the reference OIDC client.

## Design context

The PoC pattern, as implemented by PCS:

- **No XUI session reuse.** XUI does not publish a token-bearing cookie at the platform domain. Each decentralised frontend runs its own full OIDC client against IDAM.
- **SSO is at the IDAM level.** When the user arrives from XUI with an IDAM browser session already established, the decentralised frontend's `/oauth2-callback` round-trip completes silently — IDAM remembers the user.
- **XUI hands off via deep-link** with `?expected_sub=<idamUserId>` appended. The decentralised frontend validates the param against its current session's `sub` and forces re-auth on mismatch (covers the multi-IDAM-account edge case).
- **Logout chains.** A user signing out of the decentralised frontend redirects to IDAM `/o/endSession`, which clears the IDAM browser session and returns the user to a post-logout page.

The implementation uses `openid-client@6.8.4` and runs against the rse-idam-simulator (`hmctspublic.azurecr.io/hmcts/rse/rse-idam-simulator`) for local dev and E2E. Production swaps the issuer to `https://idam-web-public.aat.platform.hmcts.net/o` (or the equivalent prod URL) with no code change.

## Deliverables

### 1. Session user model (`src/libs/oidc/session-user.ts`)

Owns the user shape and `deriveUserType()`. Depended on by every guard and by the OIDC callback handler.

```ts
export type UserType = "citizen" | "solicitor" | "caseworker";

export interface CmsUser {
  sub: string;            // IDAM `sub` claim
  email: string;
  name: string;
  userType: UserType;     // derived from idamRoles
  idamRoles: string[];    // raw IDAM role list
  accessToken: string;
  idToken: string;
  refreshToken: string;
  orgId?: string;
}

export interface CmsSession extends Session {
  user?: CmsUser;
  returnTo?: string;            // populated by /login, consumed by callback
  oidcCodeVerifier?: string;    // PKCE handshake state
  oidcNonce?: string;
}
```

`deriveUserType(idamRoles: string[]): UserType` truth table:

| IDAM role present | userType |
|---|---|
| `caseworker-cms-solicitor` | `solicitor` |
| `caseworker-cms` (and not `…-solicitor`) | `caseworker` |
| `citizen` | `citizen` |
| anything else | throw — unsupported account |

Solicitor takes precedence because `caseworker-cms-solicitor` contains the caseworker substring.

### 2. OIDC client setup (`src/libs/oidc/client.ts`)

Single async `setupOidcClient()` called from `createApp()` once at boot:

1. Run `openid-client` discovery against `config.idam.issuer` (the IDAM `.well-known/openid-configuration` endpoint).
2. If the issuer is `http://localhost:...`, allow insecure discovery (simulator is plain HTTP) and seed the three stub identities via `POST /testing-support/accounts` so the auth flow has users to authenticate against.
3. Cache the resolved `Configuration` for later request handlers (`getOidcClient()`).

The simulator users seeded:

```
citizen@dev.local   /password   roles=[citizen]
recruiter@dev.local /password   roles=[caseworker-cms-solicitor]
hr@dev.local        /password   roles=[caseworker-cms]
```

These are the only stub identities — there is no hardcoded user table inside cms-template.

### 3. `/login` — kick off OIDC

Single GET handler at `src/pages/(shared)/(login)/login.ts`:

1. Validate `returnTo` (must start with `/`, no `//`, no scheme). If valid, persist on `req.session.returnTo`.
2. Generate `code_verifier` + `code_challenge` (S256). Persist verifier on `req.session.oidcCodeVerifier`.
3. If the simulator does not advertise PKCE (it does, in fact), also generate a `nonce` and persist it.
4. Call `session.save(...)` to flush the verifier/returnTo to Redis before redirecting (avoids a race where IDAM redirects back to the callback before our session is persisted).
5. Redirect to IDAM `/o/authorize?...` with `redirect_uri=config.idam.redirectUri`, `scope=config.idam.scope` (`openid profile roles`), `code_challenge`, `code_challenge_method=S256`.

`isSafeReturnTo()` is exported and unit-tested.

### 4. `/oauth2-callback` — exchange code

Single GET handler at `src/pages/(shared)/(oauth2-callback)/oauth2-callback.ts`:

1. Read `oidcCodeVerifier` + `oidcNonce` off the session. Missing verifier → 400.
2. Call `client.authorizationCodeGrant(oidc, currentUrl, { pkceCodeVerifier, idTokenExpected: true })`.
3. Decode the id_token claims to extract `sub`. Call `client.fetchUserInfo(oidc, accessToken, sub)`.
4. Read roles either from the userinfo response or the id_token claims. Pass to `deriveUserType()`.
5. Build a `CmsUser` and persist on `req.session.user`. Clear `oidcCodeVerifier`, `oidcNonce`, `returnTo`.
6. `session.save(...)` then redirect to `returnTo` or the holding page for the user type:
   - `citizen` → `/apply-to-join-hmcts/start`
   - `solicitor` → `/solicitor`
   - `caseworker` → `/caseworker`

### 5. `/logout` — destroy + chain

`src/pages/(shared)/(logout)/logout.ts` exports both GET and POST (XUI's tactical-logout pattern is GET; our own sign-out buttons POST).

1. Read `idToken` from session (for `id_token_hint`).
2. Destroy the session.
3. Redirect to IDAM `/o/endSession` with `post_logout_redirect_uri=<origin>/logged-out` and `id_token_hint`.
4. **Simulator caveat**: rse-idam-simulator advertises `end_session_endpoint` in its discovery doc but the endpoint returns 404. When `config.idam.issuer` is localhost the handler short-circuits and redirects straight to `/logged-out`. Real IDAM honours the chain.

`/logged-out` is a single page with a button back to `/`. EN + CY copy.

### 6. `setUser` middleware (`src/libs/oidc/middleware/set-user.ts`)

Trivially copies `req.session.user` to `req.user`. Always calls `next()`. Module augmentation declares `Request.user?: CmsUser`. Wired in `app.ts` immediately after `configureRedis(app, config)` and before the router.

### 7. `validateExpectedSub` middleware (`src/libs/xui-bridge/middleware/validate-expected-sub.ts`)

Mounted globally after `setUser()`. For any URL XUI might deep-link into:

1. Skip the check on `/login`, `/logout` and `/logged-out` — anonymous users hitting these with an `expected_sub` in the query would loop forever otherwise.
2. If `req.query.expected_sub` is absent → `next()`.
3. If `req.user?.sub === expected_sub` → `next()`.
4. Else: destroy `req.session.user`, redirect to `/login?returnTo=<originalUrl-with-expected_sub-stripped>&expected_sub=<expected_sub>`.

### 8. `requireRole` middleware (`src/libs/oidc/middleware/require-role.ts`)

```ts
export function requireRole(...allowed: UserType[]): RequestHandler;
```

Behaviour:
1. Anon (`req.user` undefined) → `302 /login?returnTo=<originalUrl>`.
2. Wrong type → `res.status(403).render("_errors/forbidden")`.
3. Otherwise `next()`.

### 9. `requireCaseState` middleware (`src/middleware/require-case-state.ts`)

```ts
export function requireCaseState(...states: CaseState[]): RequestHandler;
```

Pre-condition: must run after `prismaClient()` (asserts `req.db` is set, else `next(new Error("…"))`).

1. Reads `req.params.caseRef`. Resolves to a case via the scoped client.
2. Case not found → 404.
3. State not in allowed list → `res.status(409).render("_errors/case-state-locked", { currentState, requiredStates })`.
4. Else `next()`.

### 10. `prismaClient()` middleware — param alignment

`prismaClient()` reads `req.params.caseRef` (previously `caseId`), resolves the reference to a uuid via an unscoped `case.findUnique({ where: { reference }, select: { id: true } })`, then opens `withCase` with the uuid. The unscoped lookup returns nothing but the uuid; RLS still enforces every read/write inside the transaction.

### 11. XUI inbound deep-link router

`src/pages/cases/[caseRef]/event/[eventId]/index.ts` — `GET` guarded by `requireRole("solicitor", "caseworker")`, dispatches on `eventId`:

- `ext:reviewApplication` → `/caseworker/case/<caseRef>/review-application`
- `ext:viewCase` → `/<userType>/case/<caseRef>`
- default → 404 + `errors/unknown-event`

Two event ids known this ticket; later tickets add more.

### 12. Mounting guards on pages

`@hmcts-cft/simple-router` extracts handlers from `GET`/`POST` exports only; each export can be a function **or an array of functions** (`route-loader.ts:42-49`). Guards prepend into the array:

```ts
const guards = [requireRole("caseworker"), prismaClient()];
export const GET = [...guards, async (req, res) => { … }];
```

Specific mountings:

| Module(s) | Guards |
|---|---|
| `/` (index), `(shared)/*` (login/logout/logged-out/oauth2-callback/accessibility-statement/cookies) | none |
| `caseworker/index.ts` | `requireRole("caseworker")` |
| `caseworker/case/[caseRef]/*` | `requireRole("caseworker")`, `prismaClient()` |
| `caseworker/review-application/*` | `requireRole("caseworker")` (caseRef lives in the query string; `requireCaseState` lands when ticket 12 reworks this route onto a `:caseRef` segment) |
| `solicitor/index.ts` | `requireRole("solicitor")` |
| `solicitor/case/[caseRef]/*` | `requireRole("solicitor")`, `prismaClient()` |
| `solicitor/apply-to-join-hmcts/*` | `requireRole("solicitor")` |
| `cases/[caseRef]/event/[eventId]` | `requireRole("solicitor", "caseworker")` |
| `(citizen)/apply-to-join-hmcts/*` | `requireRole("citizen")` |

### 13. xui-bridge helper

`src/libs/xui-bridge/return-url.ts` exports `xuiCaseDetailsUrl(caseRef, xuiBaseUri)` for later tickets to build the return-to-XUI URL on event completion.

### 14. Error templates

Three new Nunjucks files under `src/pages/errors/`:

- `forbidden.njk` (HTTP 403)
- `case-state-locked.njk` (HTTP 409 with `currentState`/`requiredStates` locals)
- `unknown-event.njk` (HTTP 404 with `eventId` local)

All extend `_layouts/citizen.njk`, EN + CY. Templates use flat locale keys (`{{ title }}`) — `@hmcts-cft/express-govuk-starter`'s render interceptor flattens `{ en, cy }` into the chosen locale's keys.

### 15. Config

```jsonc
// config/default.json
{
  "idam": {
    "issuer": "http://localhost:5062/o",
    "clientId": "cms-template",
    "clientSecret": "cms-template-idam-secret",
    "redirectUri": "http://localhost:3209/oauth2-callback",  // simulator + IDAM accept this verbatim

    "scope": "openid profile roles"
  }
}
```

`custom-environment-variables.json` maps each to the conventional IDAM env var. No `useStub` flag — localhost issuer detection drives the simulator-specific behaviour (seed + endSession bypass).

### 16. Docker compose

`docker-compose.yml` boots `hmctspublic.azurecr.io/hmcts/rse/rse-idam-simulator:latest` on port 5062 alongside Postgres + Redis. The simulator stores arbitrary users via `/testing-support/accounts` (seeded at app boot).

### 17. Tests

**Unit** (colocated, `*.test.ts`):
- `session-user.test.ts` — `deriveUserType` truth table
- `set-user.test.ts` — copies session.user → req.user
- `validate-expected-sub.test.ts` — no param / match / mismatch / `/login` & `/logout` & `/logged-out` skip
- `require-role.test.ts` — anon redirect, wrong type 403, allowed pass-through
- `require-case-state.test.ts` — no `req.db` errors, 404 / 409 / pass-through
- `login.test.ts` — `isSafeReturnTo` validation rules
- `xui-bridge/return-url.test.ts` — URL composition
- `stub-jwt.test.ts` — removed (the stub is gone)

Prisma + openid-client mocked. No DB / network for unit tests.

**Integration** (`test/integration/require-case-state.test.ts`): three cases against a real Postgres via `withCase` — DRAFT pass, AWAITING_SPONSOR 409, unknown ref 404.

**E2E** (`test/e2e/tests/auth.spec.ts`): nine scenarios driving the real OIDC handshake against the simulator —
1. anon caseworker route → IDAM login form
2. anon solicitor route → IDAM login form
3. citizen sign-in → `/apply-to-join-hmcts/start`
4. caseworker sign-in → `/caseworker`
5. solicitor sign-in → `/solicitor`
6. wrong-type → 403 forbidden page
7. matching `expected_sub` → inbound router redirects through to the target page
8. mismatching `expected_sub` → session cleared + bounced to login
9. logout → `/logged-out`

The `signIn` helper fills the simulator's username/password form. The simulator returns the **email** as the OIDC `sub` claim (real IDAM uses a UUID); the helper test data uses email-as-sub.

## Out of scope

- Real IDAM in deployed environments — config flips `idam.issuer` to the deployed IDAM URL, no code change.
- Real Role Assignment Service call — `resolveRolesForCase` continues to return `[]` until Ticket 4.
- The `:base/cases/case-create/:jurisdiction/:caseType/:eventId` inbound URL — Ticket 9 (solicitor application journey).
- Anti-CSRF on POST endpoints — `@hmcts-cft/express-govuk-starter` provides CSRF via session helpers; we rely on that.
- Audit logging of login/logout events — Ticket 13.
- Real `id_token_hint` validation in the simulator's endSession (it doesn't implement endSession at all).

## Acceptance

- `GET /caseworker` unauthenticated → `302 /login` → IDAM login form.
- `GET /` unauthenticated → `200`.
- After IDAM authentication: `req.user` populated, `sub` from the id_token claim, `userType` derived from IDAM roles.
- Signed-in citizen hitting `/caseworker` → `403` + forbidden page (not a redirect).
- A signed-in caseworker hitting `/cases/CMS-1/event/ext:reviewApplication?expected_sub=hr@dev.local` → `302 /caseworker/case/CMS-1/review-application`.
- Same URL signed in as a different user → session cleared and bounced to login.
- `GET /logout` → session destroyed + IDAM endSession URL (or `/logged-out` direct against the simulator).
- `req.user` is set on every request after `setUser`; no production code reads `req.session.user` outside `set-user.ts` and the `/oauth2-callback` handler.
- All unit tests pass without a database or network.
- The integration and E2E suites pass against the docker stack (Postgres + Redis + rse-idam-simulator).
