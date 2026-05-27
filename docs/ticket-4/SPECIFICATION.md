# Ticket 4 — Scoped Prisma client middleware

Build the per-request middleware that opens an RLS-scoped database transaction for a case, exposes it on `req.db`, and feeds the union of user-type and case-level roles into the Postgres session variables. This is gate 3 of the three-gate access-control model documented in [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md); ticket 3 owns gate 1 (user type), ticket 5 owns the real gate 2 (RAS).

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md), [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md), [`../ticket-1/SPECIFICATION.md`](../ticket-1/SPECIFICATION.md) for the `withCase()` primitive this layers on.

## Goal

After this ticket, any guarded page handler can read from a Postgres-scoped Prisma client without writing any RLS-aware code:

```ts
export const GET = [
  requireRole("caseworker"),  // gate 1
  prismaClient(),              // gates 2 + 3 (this ticket)
  async (req, res) => {
    const c = await req.db.case.findUnique({ where: { reference: req.params.caseRef }});
    // RLS has already filtered rows/columns; req.db is a Prisma TransactionClient.
  }
];
```

The middleware composes:

- **Identity** — `req.user.sub` (set by `setUser()` from ticket 3).
- **User-type role** — `req.user.userType.toUpperCase()` (e.g. `CASEWORKER`).
- **Case roles** — `await resolveRolesForCase(userId, caseId)` (stubbed to `[]` until ticket 5 wires the real RAS call; values will be bracket-wrapped like `[CREATOR]`).
- **Case scope** — the uuid resolved from `req.params.caseRef` via an unscoped `findUnique`.

…into a single `withCase()` transaction that sets `app.user_id`, `app.case_id`, `app.user_roles`, and runs the request inside it.

## Deliverables

### 1. `prismaClient()` middleware (`src/libs/prisma-client/middleware/prisma-client.ts`)

```ts
export function prismaClient(): RequestHandler;
```

Behaviour:

1. Read `req.params.caseRef`. If absent, call `next()` and skip (page that doesn't need a case).
2. Read `req.session.user`. If absent, call `next()` and skip (anonymous request — `requireRole` would have already redirected on a guarded route; this is the safety net).
3. Resolve `caseRef → uuid` via `prisma.case.findUnique({ where: { reference: caseRef }, select: { id: true } })` on the **unscoped** singleton. Returns nothing but the uuid. If the lookup returns null → call `next()` and let the handler 404.
4. Compute `userTypeRole = user.userType.toUpperCase()` (CITIZEN / SOLICITOR / CASEWORKER).
5. Compute `caseRoles = await resolveRolesForCase(user.sub, caseRow.id)` — currently `[]` until ticket 5.
6. `roles = [userTypeRole, ...caseRoles]`.
7. Open `withCase({ id: user.sub, roles }, caseRow.id, async (db) => { req.db = db; await pendingResponse(res, next); })`. The `pendingResponse` helper keeps the transaction open until `finish`/`close`/`error` fires on the response.
8. Errors propagate to `next(err)`.

The reference→uuid lookup is the one identity-aware DB call in the chain — `withCase` itself wants the uuid because the `app.case_id` session var is typed `uuid`. Downstream RLS still enforces every read/write inside the transaction.

### 2. `configurePrismaClient(app)` — boot wiring (same file)

```ts
export function configurePrismaClient(app: Express): void;
```

Sets `app.locals.unscopedDb = prisma`. Called once from `createApp()` between `configureRedis` and the OIDC setup. The unscoped client is used by healthcheck, the un-scoped case-ref lookup inside the middleware, and any future cron/script paths that legitimately bypass RLS.

### 3. Request type augmentation

In the same file, declare the global augmentations:

```ts
declare module "express-serve-static-core" {
  interface Request {
    db?: ScopedClient;
  }
  interface Locals {
    unscopedDb: PrismaClient;
  }
}
```

`req.db` is the only sanctioned read site for case-scoped tables.

### 4. Role-union convention

`app.user_roles` (Postgres session var) receives the comma-joined union:

| Source | Convention | Examples |
|---|---|---|
| User-type role (this ticket) | `SCREAMING_SNAKE`, derived from `req.user.userType` | `CITIZEN`, `SOLICITOR`, `CASEWORKER` |
| Case roles (ticket 5 supplies) | `[SCREAMING_SNAKE]`, bracket-wrapped | `[CREATOR]`, `[SPONSOR_1]`, `[SPONSOR_2]` |

Full naming convention and rationale in [`../ACCESS_CONTROL.md`](../ACCESS_CONTROL.md) § "Role vocabulary". The database treats both as opaque strings — the bracketing is a textual signal for humans reading SQL and the `column_role_access` seed.

### 5. Lib structure

The middleware lives inside `libs/prisma-client/` rather than `src/middleware/`, matching the precedent set by `libs/oidc/middleware/` and `libs/xui-bridge/middleware/`:

```
src/libs/prisma-client/
├── index.ts              # barrel — re-exports primitives + middleware
├── prisma.ts             # singleton + PrismaPg adapter + pg.Pool
├── db-client.ts          # withCase, withBypass (identity-free)
├── generated/            # prisma generate output
└── middleware/
    ├── prisma-client.ts        # configurePrismaClient, prismaClient()
    └── require-case-state.ts   # requireCaseState() (ticket 3)
```

The lib exposes everything through a single barrel; consumers import via the Node subpath import `#prisma-client`:

```ts
import { configurePrismaClient, prismaClient } from "#prisma-client";
```

`#prisma-client` resolves via `package.json#imports` — no `tsconfig.json#paths`, no build-time alias rewriter.

The lib's middleware imports from sibling libs by their subpath imports too:

```ts
import type { CmsSession } from "#oidc";
import { resolveRolesForCase } from "#role-assignment-service";
```

This is the one place where `libs/prisma-client/` is no longer purely a DB primitive — the middleware orchestrates oidc + role-assignment-service + prisma. The primitive modules (`prisma.ts`, `db-client.ts`) stay identity-free; only `middleware/` reaches out.

### 6. Mounting in handler arrays

```ts
// caseworker case-detail page
export const GET = [
  requireRole("caseworker"),   // gate 1 — anonymous → 302, wrong type → 403
  prismaClient(),              // gates 2 + 3 — opens withCase, sets req.db
  requireCaseState("DRAFT"),   // routing — reads req.db, 409 on wrong state
  handler                      // reads req.db.{model}.{op}
];
```

Order matters:

- `requireRole` must precede `prismaClient` because `prismaClient` reads `req.user.userType`.
- `requireCaseState` must follow `prismaClient` because it reads `req.db`.

### 7. Identity-aware lookup is permitted at one site only

Step 3 above (reference→uuid lookup on the unscoped client) is the only place inside the middleware where the unscoped DB is touched. It returns nothing but the uuid; no field data leaks. Once `withCase` opens the transaction, every subsequent statement is gated by RLS — including statements the handler issues against `req.db`.

If a future change adds another unscoped read here, it should be reviewable in isolation.

### 8. Tests

- **Unit tests** for `prismaClient()` aren't worth writing: it's a thin orchestrator over `withCase`, `prisma`, `resolveRolesForCase`, and a `findUnique`. The interesting behaviour is in the integration of those parts.
- **Integration** — `test/integration/require-case-state.test.ts` exercises `withCase()` directly against a real Postgres, covering the substrate `prismaClient()` builds on. `requireCaseState` is the natural surface area to test against: it depends on `req.db` being set correctly.
- **E2E** — covered indirectly by `test/e2e/tests/auth.spec.ts`. Pages that mount `prismaClient()` still 404 / 500 cleanly when RLS hides everything (today's stubbed-RAS state); ticket 5 will harden these once roles arrive.

## Out of scope

- **Real Role Assignment Service call**. Ticket 5 (updated in `PROJECT_SPECIFICATION.md` to include "Implement get roles from RAS") owns the implementation. Today `resolveRolesForCase` returns `[]`, so `app.user_roles` contains only the user-type role. Caseworker-default access rules (e.g. `column_role_access` rows with `role='CASEWORKER'`) work; row-level `[CREATOR]`/`[SPONSOR_*]` grants don't.
- **Local `case_user_role` table** for citizen-owned case roles. Will likely be one of the sources `resolveRolesForCase` consults — but designed in ticket 5 alongside the RAS integration.
- **Per-request caching of `resolveRolesForCase`**. Premature while the stub is free; worth re-measuring once RAS is a real network call.
- **`withBypass()` route middleware**. Available as a primitive in `libs/prisma-client/`; no request-scoped middleware wraps it. Bypass call sites stay small and individually reviewable per `CASE_FIELD_ACCESS.md` § "Bypass for admin and cron".
- **Audit-event surface**. The audit trigger fires because `withCase` sets `app.user_id`; that contract is owned by ticket 1's substrate, not this ticket.

## Acceptance

- `GET /caseworker/case/CMS-1` from a caseworker with a valid session:
  - `requireRole("caseworker")` passes.
  - `prismaClient()` resolves `CMS-1` → uuid, opens a transaction with `app.user_id = <sub>`, `app.case_id = <uuid>`, `app.user_roles = 'CASEWORKER'`, and assigns the scoped client to `req.db`.
  - The handler can call `req.db.case.findUnique(...)` and reads are gated by RLS / column-masking views.
  - On response `finish`, the transaction commits; on error, it rolls back (including any audit rows).
- `GET /caseworker/case/UNKNOWN-REF`: `findUnique` returns null, middleware skips `withCase`, `req.db` stays undefined, the handler renders 404.
- Anonymous request to a `prismaClient()`-guarded route: `requireRole` redirects before the middleware runs; `req.db` is never set.
- Ticket 5 lands: `resolveRolesForCase` returns `["[CREATOR]"]`; `app.user_roles` becomes `'CASEWORKER,[CREATOR]'` without any change to this middleware.
- `import { prismaClient } from "#prisma-client"` resolves under tsx (dev), Vitest (test), and `node` (prod) without `tsconfig.json#paths` or a post-build rewriter.

## Status

Implemented across the following commits (in order):

- Substrate (`withCase`, `withBypass`, `prisma` singleton) — ticket 1.
- Initial middleware living at `src/middleware/prisma-client.ts`, identity from `req.session.user.sub`, roles from `resolveRolesForCase` only — `8923162`.
- Role-union added (user-type role merged with case roles) — `07c15a0`.
- Middleware moved into `src/libs/prisma-client/middleware/` for symmetry with `libs/oidc/middleware/` and `libs/xui-bridge/middleware/`; lib barrel added — `48a4447`.
- Subpath imports (`#prisma-client`) — `b20b39f`.

What remains for "done": ticket 5 wires `resolveRolesForCase` to the real Role Assignment Service (and likely a local `case_user_role` table for citizen-owned roles). Nothing in this middleware changes when that lands.
