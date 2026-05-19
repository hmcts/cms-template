# Ticket 3 — Login flow, user middleware, role / state guards, XUI handoff

Wire authentication, the two access-control middlewares the rest of the journeys depend on, and the XUI ↔ cms-template handoff shape from the [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys). After this ticket the application has:

- a real session-shaped login (stub-IDAM under the hood — same call sequence as production),
- a typed `req.user`,
- two declarative guards (`requireRole`, `requireCaseState`) that every handler can opt into,
- `expected_sub` validation on inbound deep-links from XUI,
- a logout chain that mirrors PCS's tactical logout mitigation.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md) § "User journey overview" and § "Roles". [`../ticket-1/SPECIFICATION.md`](../ticket-1/SPECIFICATION.md) for the scoped client / `req.db` substrate this ticket layers onto. The [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys) for the XUI integration shape.

## Design context

The PoC pattern (PCS, the reference implementation):

- **No XUI session reuse.** XUI does not publish a token-bearing cookie at the platform domain. Each decentralised frontend runs its own full OIDC client against IDAM.
- **SSO is at the IDAM level.** When the user arrives from XUI with an IDAM browser session already established, the decentralised frontend's `/oauth2/callback` round-trip completes silently — IDAM remembers the user.
- **XUI hands off via deep-link** with `?expected_sub=<idamUserId>` appended. The decentralised frontend validates the param against its current session's `sub` and forces re-auth on mismatch (covers the multi-IDAM-account edge case).
- **Logout chains.** A professional signing out of the decentralised frontend redirects to `${xuiBaseUri}/auth/logout`, which chains to IDAM `/o/endSession`. Citizens skip XUI and chain directly to IDAM.

This ticket implements all of the above against a **stub IDAM** — a local route that picks a stub user and issues a fake token. The URL shape, session shape, and middleware sequence match production. Replacing the stub with a real OIDC client (e.g. `openid-client` configured against IDAM) is the production wiring; out of scope here.

## Deliverables

### 1. Session user model (`src/middleware/session-user.ts`)

Move `CmsUser` / `CmsSession` out of `stub-oidc.ts` into a new module that owns user shape and is depended on by every guard. New shape:

```ts
export type UserType = "citizen" | "solicitor" | "caseworker";

export interface CmsUser {
  sub: string;            // IDAM user id (the OIDC `sub` claim)
  email: string;
  name: string;
  userType: UserType;     // derived from idamRoles
  idamRoles: string[];    // raw IDAM role list
  accessToken: string;    // IDAM access token (JWT) — stubbed
  idToken: string;        // IDAM id_token — needed for IDAM logout's id_token_hint
  refreshToken: string;
  orgId?: string;         // solicitor only
}

export interface CmsSession extends Session {
  user?: CmsUser;
  returnTo?: string;      // populated by requireRole, consumed by /auth/login POST
}
```

The path-keyed `developerApplication` blob currently on `CmsSession` is removed — drafts live in Postgres under the ticket-1 schema, not the session.

`deriveUserType(idamRoles: string[]): UserType`:

| IDAM role present | userType |
|---|---|
| `caseworker-cms-solicitor` | `solicitor` |
| `caseworker-cms` (and not `…-solicitor`) | `caseworker` |
| `citizen` | `citizen` |
| anything else | throw at login time — unsupported account |

Solicitor takes precedence over caseworker because the solicitor IDAM string contains the caseworker substring.

### 2. Stub IDAM login (`src/pages/auth/login.ts`, `src/pages/auth/login.njk`)

Single OIDC-shaped flow — no `type=xui` split. The route's job is to behave like IDAM's hosted login page for both citizens and professionals.

- **`GET /auth/login`** — renders the stub login form. Query string:
  - `returnTo` — local path the user is sent back to on success. Validated (must start with `/`, no `//`, no scheme). Mismatched/missing → fall back to the holding page for the user's type.
  - `expected_sub` (optional) — propagated through to the POST as a hidden field. If present, the user picker filters to only the stub user with the matching `sub`.
  - Lists all stub users (or just the matching one if `expected_sub` is set) as a button-per-user form. In production this is replaced by IDAM's hosted login; the stub picker is the dev fiction.
- **`POST /auth/login`** — body `{ email, returnTo?, expected_sub? }`. Looks the email up in the stub table, builds a `CmsUser` (computing `userType` via `deriveUserType`, manufacturing fake `sub`/`accessToken`/`idToken`/`refreshToken`), persists it on `req.session.user`, then redirects to:
  1. `req.body.returnTo` if it passes the same validation as on GET, else
  2. the holding page for the userType:
     - `citizen` → `/apply-to-join-hmcts`
     - `solicitor` → `/solicitor`
     - `caseworker` → `/caseworker`

Stub user table is the same three identities as today, now with `sub`, `idamRoles`, stub tokens:

```ts
const STUB_USERS: CmsUser[] = [
  {
    sub: "u-citizen-1", email: "citizen@dev.local", name: "Alex Citizen",
    userType: "citizen", idamRoles: ["citizen"],
    accessToken: stubJwt("u-citizen-1"), idToken: stubJwt("u-citizen-1"), refreshToken: "stub-refresh",
  },
  {
    sub: "u-recruiter-1", email: "recruiter@dev.local", name: "Riley Recruiter",
    userType: "solicitor", idamRoles: ["caseworker-cms-solicitor"], orgId: "ORG-DTSSE-PARTNERS",
    accessToken: stubJwt("u-recruiter-1"), idToken: stubJwt("u-recruiter-1"), refreshToken: "stub-refresh",
  },
  {
    sub: "u-hr-1", email: "hr@dev.local", name: "Harper Reviewer",
    userType: "caseworker", idamRoles: ["caseworker-cms"],
    accessToken: stubJwt("u-hr-1"), idToken: stubJwt("u-hr-1"), refreshToken: "stub-refresh",
  },
];
```

`stubJwt(sub)` emits an unsigned JWT (`{ "alg": "none" }` header + a body containing `sub`, `roles`, `iat`, `exp` 1h out). Sufficient for downstream code paths that decode-but-don't-verify the token (e.g. building XUI header models in later tickets). Real signing comes with the production OIDC client.

The path-inference auto-signin currently in `stubOidc()` is removed.

### 3. `setUser` middleware (`src/middleware/set-user.ts`)

Replaces `stubOidc`. Reads `req.session.user` and assigns to `req.user`. No DB calls. Always `next()`.

Module augmentation:

```ts
declare module "express-serve-static-core" {
  interface Request {
    user?: CmsUser;
  }
}
```

Wired in `app.ts` immediately after `configureRedis(app, config)` (which owns the session) and before any router or guard. The existing `stubOidc()` import and call are deleted.

### 4. `validateExpectedSub` middleware (`src/middleware/validate-expected-sub.ts`)

Implements the PoC's "Identity Consistency" check. Runs after `setUser`, before any guard.

```ts
export function validateExpectedSub(): RequestHandler;
```

Behaviour:

1. If `req.query.expected_sub` is absent → `next()` (no-op).
2. If `req.user?.sub === expected_sub` → `next()`.
3. Else (no user, or wrong user): destroy `req.session.user` (so a stale session is cleared), then redirect to `/auth/login?returnTo=<originalUrl-with-expected_sub-stripped>&expected_sub=<expected_sub>`.

Mounted globally in `app.ts` after `setUser`, before the router. This means every route — guarded or not — honours the param if XUI ever forwards a user to a non-guarded endpoint.

### 5. `requireRole` middleware (`src/middleware/require-role.ts`)

```ts
export function requireRole(...allowed: UserType[]): RequestHandler;
```

Behaviour:

1. If `req.user` is undefined → redirect `302 /auth/login?returnTo=<encoded req.originalUrl>`. No `type=xui` split (IDAM hosts the login for everyone; the stub stands in).
2. If `req.user.userType` is not in `allowed` → render `errors/forbidden.njk` with HTTP 403. Minimal GOV.UK error page, EN+CY copy, link back to `/`, sign-out link.
3. Otherwise `next()`.

Note: `requireRole('citizen', 'solicitor')` (mixed) is allowed. The login destination is the same regardless of mix.

### 6. `requireCaseState` middleware (`src/middleware/require-case-state.ts`)

```ts
export function requireCaseState(...states: CaseState[]): RequestHandler;
```

Pre-conditions:
- Must run **after** `prismaClient()` — relies on `req.db`. If `req.db` is undefined, call `next(new Error("requireCaseState must run after prismaClient()"))`.
- Reads `req.params.caseRef`.

Behaviour:
1. `const c = await req.db.case.findUnique({ where: { reference: caseRef }, select: { state: true } });`
2. `c` is null → 404 (RLS already filtered; either no access or no such case).
3. `c.state` not in `states` → render `errors/case-state-locked.njk` with HTTP 409, locals `{ currentState, requiredStates }`. EN+CY.
4. Otherwise `next()`.

### 7. Param naming alignment (`src/middleware/prisma-client.ts`)

`prismaClient()` currently reads `req.params.caseId`. The existing routes (`/solicitor/case/[caseRef]`, `/caseworker/case/[caseRef]`) use `caseRef`. This ticket aligns them: the middleware reads `req.params.caseRef`, resolves `reference → id` via `req.db.case.findUnique({ where: { reference }, select: { id: true } })` before opening `withCase`. If the reference is unknown, `next()` is called without setting `req.db` — the RLS-protected handler then 404s.

The `findUnique` runs against the **unscoped** client (`app.locals.unscopedDb`) — the lookup happens *before* `withCase` opens its scoped transaction, so RLS isn't applied. This is fine: the lookup returns the uuid only, and the subsequent `withCase` + downstream queries enforce access. (Alternative: change `withCase`'s signature to accept `reference` and resolve inside the transaction. Considered; rejected because every other caller of `withCase` works in uuids and the asymmetry is more confusing than the small unscoped lookup.)

### 8. XUI inbound deep-link router (`src/pages/cases/[caseRef]/event/[eventId]/index.ts`)

The PoC defines two inbound URL shapes XUI redirects to:

- `:baseUrl/cases/:caseRef/event/:eventId?expected_sub=…`
- `:baseUrl/cases/case-create/:jurisdiction/:caseType/:eventId?expected_sub=…`

This ticket implements the **first** as a generic handler that dispatches to the right cms-template page based on `eventId`. The second (case create) is deferred to ticket 9 (solicitor application journey) — the URL contract is documented here so ticket 9 follows it.

Handler:

```ts
export const middleware = [requireRole("solicitor", "caseworker")];
export const GET = (req, res) => {
  const { caseRef, eventId } = req.params;
  switch (eventId) {
    case "ext:reviewApplication":
      return res.redirect(`/caseworker/case/${caseRef}/review-application`);
    case "ext:viewCase":
      return res.redirect(`/${req.user!.userType}/case/${caseRef}`);
    default:
      return res.status(404).render("errors/unknown-event", { eventId });
  }
};
```

For ticket 3 only two event ids are mapped (the ones existing pages cover). Later tickets add cases as they add events. The handler relies on `validateExpectedSub` having already run (mounted globally), so by the time it executes either the user matches `expected_sub` or they've been bounced to login.

### 9. Mounting the guards

Guards mount **per page module**. `@hmcts-cft/simple-router` extracts handlers from `GET`/`POST`/etc. exports only (see `extractHandlers` in `route-loader.ts`), and accepts either a function or an array. The convention is therefore to prepend guards into the array:

```ts
const guards = [requireRole("caseworker"), prismaClient()];
export const GET = [...guards, async (req, res) => { … }];
export const POST = [...guards, async (req, res) => { … }];
```

Order matters — `prismaClient()` always before `requireCaseState`. Local `guards` const avoids repeating the list across HTTP methods on the same page.

| Module(s) | Middleware order |
|---|---|
| `auth/login`, `auth/logout` | none |
| `/` (index), `(global)/*` | none |
| `caseworker/index.ts` | `requireRole("caseworker")` |
| `caseworker/case/[caseRef]/*` | `requireRole("caseworker")`, `prismaClient()` |
| `caseworker/review-application/*` | `requireRole("caseworker")`, `prismaClient()`, `requireCaseState("AWAITING_REVIEW")` |
| `solicitor/index.ts` | `requireRole("solicitor")` |
| `solicitor/case/[caseRef]/*` | `requireRole("solicitor")`, `prismaClient()` |
| `cases/[caseRef]/event/[eventId]` | `requireRole("solicitor", "caseworker")` (XUI inbound) |
| `(citizen)/apply-to-join-hmcts/(start)/*` | `requireRole("citizen")` |
| `(citizen)/apply-to-join-hmcts/(personal-details \| experience \| check-answers)/*` | declared as intent for ticket 6 — these pages don't yet carry `:caseRef`. Ticket 6 reworks the citizen journey onto the new schema and adds the `requireCaseState("DRAFT")` guard then. |
| `(citizen)/apply-to-join-hmcts/(confirmation)` | `requireRole("citizen")` |

### 10. Logout chain (`src/pages/auth/logout.ts`)

Two routes:

- **`POST /auth/logout`** — destroys `req.session.user`, then redirects per user type:
  - `solicitor` or `caseworker` → `${xuiBaseUri}/auth/logout` (PCS's tactical mitigation — XUI's own logout chains down to IDAM `/o/endSession`).
  - `citizen` → `${idamWebPublicUri}/o/endSession?id_token_hint=<idToken>&post_logout_redirect_uri=<base>/`.
  - In dev with stub IDAM, both chain destinations are stubbed: a tiny stub endpoint at `/auth/stub-end-session` that just redirects to `/`. Toggle controlled by `idam.useStub` config (default `true` outside production).

- **`GET /auth/logged-out`** — the post-logout landing page. EN+CY. Single button back to `/`. No auth required.

Config additions:

```jsonc
// config/default.json
{
  "xui": { "baseUri": "https://manage-case.aat.platform.hmcts.net" },
  "idam": {
    "webPublicUri": "https://idam-web-public.aat.platform.hmcts.net",
    "useStub": true
  }
}
```

`xui.baseUri` already exists. `idam.*` is new.

### 11. Holding pages and XUI return URL

The existing `/`, `/solicitor`, `/caseworker`, `/apply-to-join-hmcts/(start)` pages serve as the holding/landing destinations after login. No new templates.

The PoC's "return journey" responsibility — when a professional finishes a task on cms-template, redirect back to XUI — is implemented by a small helper exported alongside the XUI config:

```ts
// src/libs/xui-bridge/return-url.ts
export function xuiCaseDetailsUrl(caseRef: string): string;
```

The helper is exported in this ticket but not yet used — ticket 10/11/12 will call it from their event-completion handlers. Wiring it now means later tickets don't have to rediscover the URL contract.

### 12. Error templates

Three new Nunjucks files under `src/pages/errors/`:

- `forbidden.njk` — HTTP 403 user-friendly page. EN+CY.
- `case-state-locked.njk` — HTTP 409 with `currentState`, `requiredStates` locals. EN+CY.
- `unknown-event.njk` — HTTP 404 when XUI redirects with an `ext:` event id cms-template doesn't recognise. EN+CY.

Templates only — no handler `.ts` files. The middlewares render them directly with `res.status(...).render(...)`.

### 13. Tests

**Unit tests** (colocated, `*.test.ts`):
- `require-role.test.ts` — anon → login redirect, wrong type → 403, right type → next, mixed allowed list.
- `require-case-state.test.ts` — no `req.db` → error, no case → 404, wrong state → 409 render, right state → next.
- `validate-expected-sub.test.ts` — no param → next, param matches → next, param mismatches → session cleared + redirect, param present but no session → redirect.
- `set-user.test.ts` — session absent → no `req.user`, session present → populated.
- `session-user.test.ts` — `deriveUserType` truth table including solicitor-precedence-over-caseworker.
- `auth/login.test.ts` — `returnTo` validation (rejects `//evil.com`, `https://evil.com`; accepts `/foo`, `/foo?bar=baz`).
- `auth/logout.test.ts` — citizen → IDAM endSession URL with `id_token_hint`; solicitor/caseworker → XUI `/auth/logout`; both clear the session first; stub mode flips both to `/auth/stub-end-session`.

All Prisma access mocked. No DB required for any unit test in this ticket.

**Integration tests** (`test/integration/require-case-state.integration.test.ts`):
- Case in DRAFT, hit a `requireCaseState("DRAFT")`-guarded route → 200.
- Same case in AWAITING_SPONSOR → 409.
- Anonymous → 302 to `/auth/login`.

**E2E tests** (`test/e2e/auth.spec.ts`):
- Three scenarios, one per user type: unauthenticated visit a guarded page → land on stub login → submit → land on the correct holding page → user name visible in the GOV.UK header.
- One XUI-handoff scenario: visit `/cases/case-001/event/ext:reviewApplication?expected_sub=u-hr-1` cold → bounced to login → pick the matching stub user → land on `/caseworker/case/case-001/review-application`.
- One mismatch scenario: signed in as `u-hr-1`, hit `/cases/case-001/event/ext:viewCase?expected_sub=u-recruiter-1` → session cleared + bounced to login.

## Out of scope

- Real IDAM OIDC integration (client registration, JWKS validation, refresh-token rotation, real endSession). The stub stands in.
- Real Role Assignment Service call — `resolveRolesForCase` continues to return `[]` until Ticket 4.
- The `:base/cases/case-create/:jurisdiction/:caseType/:eventId` inbound URL — Ticket 9 (solicitor application journey).
- Anti-CSRF on the login form — `@hmcts-cft/express-govuk-starter` already provides CSRF via session helpers; we rely on that.
- Audit logging of login/logout events — Ticket 13.
- Two-factor, step-up, IDAM PIN flows — out of scope for the demo.
- A user-switch UI in dev — sign out and back in as someone else.
- Real `id_token_hint` validation — stub tokens are unsigned and only used for endSession URL construction.

## Acceptance

- `GET /caseworker` unauthenticated → `302 /auth/login?returnTo=%2Fcaseworker`.
- `GET /solicitor` unauthenticated → `302 /auth/login?returnTo=%2Fsolicitor`.
- `GET /apply-to-join-hmcts` unauthenticated → `302 /auth/login?returnTo=%2Fapply-to-join-hmcts`.
- `GET /` unauthenticated → `200`.
- `POST /auth/login` with `email=citizen@dev.local`, `returnTo=/apply-to-join-hmcts` → `302 /apply-to-join-hmcts`, session populated, `req.user.userType === "citizen"` on the next request.
- `POST /auth/login` with `returnTo=//evil.com` → falls back to the holding page for the user type.
- A signed-in citizen hitting `/caseworker` → renders `errors/forbidden.njk` with HTTP 403 (not a redirect).
- A signed-in caseworker hitting `/caseworker/case/<ref>/review-application` for a case in DRAFT → renders the state-locked error with HTTP 409.
- `GET /cases/case-001/event/ext:reviewApplication?expected_sub=u-hr-1` signed in as `u-hr-1` → `302 /caseworker/case/case-001/review-application`.
- Same URL signed in as a *different* user → session cleared and `302 /auth/login?returnTo=...&expected_sub=u-hr-1`.
- `POST /auth/logout` signed in as a caseworker → `302 https://manage-case.aat.platform.hmcts.net/auth/logout` (or `/auth/stub-end-session` with `idam.useStub=true`); session is empty afterwards.
- `POST /auth/logout` signed in as a citizen → `302 https://idam-web-public.aat.platform.hmcts.net/o/endSession?id_token_hint=…&post_logout_redirect_uri=…` (or stub equivalent).
- `req.user` is set on every request after `setUser`; no production code reads `req.session.user` outside `set-user.ts` and `auth/*.ts`.
- All unit tests pass without a database.
- The integration and E2E suites pass against the docker stack.
