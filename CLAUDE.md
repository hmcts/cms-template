# HMCTS CMS Template AI Development Guide

Exemplar HMCTS Case Management System. Demonstrates multi-user-type access (citizen, solicitor, caseworker), locally-managed case data with a CCD proxy, Postgres-enforced row- and column-level access control, an audit trail driven by triggers, and a custom Prisma generator that emits the SQL for all of the above from annotated models.

## Core Development Commands

```bash
# Development
yarn deps:up                    # Start Postgres, Redis, CCD, IDAM-sim, S2S, CCD API gateway, XUI
yarn db:bootstrap               # First run: create roles, helpers, audit fn
yarn db:migrate:dev             # Apply Prisma migration + db-access.sql
yarn dev                        # Run app + asset watcher concurrently

# Local XUI (Manage Cases) for the decentralised-events loop
./.docker/xui/pull-secrets.sh   # First run: pull XUI secrets from the rpx-aat key vault (az login required)
                                # XUI runs on :3010 (SRT image with ext:* decentralised redirects); it
                                # redirects CMS ext:* events to cms-template via DECENTRALISED_CASE_TYPE_CONFIG.
                                # See docs/ticket-10 for the round-trip.
./scripts/import-ccd-definition.sh  # Import the CCD case-type so XUI Create Case has a jurisdiction.
                                # (E2E does this automatically via test/e2e/global-setup.ts.)
                                # Known local quirk: the IDAM simulator has no SSO, so XUI re-prompts for
                                # login on each OAuth round-trip — real IDAM re-auths silently.

# Testing
yarn test                       # Unit tests (colocated *.test.ts under src/)
yarn test:integration           # DB-backed integration tests (test/integration/)
yarn test:e2e                   # Playwright (test/e2e/)
yarn test:coverage              # Coverage report (unit)

# Code Quality
yarn lint                       # Biome check
yarn lint:fix                   # Biome auto-fix
yarn format                     # Biome format

# Database Operations
yarn db:bootstrap               # Apply prisma/bootstrap.sql (roles, helpers, audit fn) — idempotent
yarn db:migrate:dev             # prisma migrate dev + apply generated prisma/db-access.sql
yarn db:migrate                 # Production: prisma migrate deploy + db-access.sql
yarn db:generate                # prisma generate (rewrites src/libs/prisma-client/generated/ + prisma/db-access.sql)
yarn db:studio                  # Open Prisma Studio
```

## Project Structure

Single-app layout, not a monorepo. Workspace libs live under `src/libs/`, referenced via Yarn 4 `portal:` from the root package.

```
cms-template/
├── prisma/
│   ├── schema.prisma           # Single-file schema with @case-scoped / @row-role / @row-party / @access annotations
│   ├── bootstrap.sql           # Roles, helpers (app_case, app_roles, …), audit function — hand-written, idempotent
│   ├── db-access.sql           # Generated: RLS policies, audit triggers, masking views, INSTEAD OF triggers, column seed
│   └── migrations/             # Prisma migration history
├── src/
│   ├── server.ts               # Process entry
│   ├── app.ts                  # createApp() — wires every configure-X step in order
│   ├── middleware/             # App-boot wiring (called once during createApp)
│   │   ├── redis.ts            # configureRedis(app, config) → app.locals.redis + session store
│   │   └── cft-ui-component-lib.ts # configureCftUiComponentLib(app) — styles, nunjucks, xui header/footer locals
│   ├── libs/                   # Workspace libs (each its own package.json or plain TS folder)
│   │   ├── prisma-client/      # Prisma client + withCase/withBypass + per-request scoping
│   │   │   ├── prisma.ts       # Singleton + PrismaPg adapter + pg.Pool
│   │   │   ├── db-client.ts    # withCase(user, caseId, fn), withBypass(fn)
│   │   │   ├── generated/      # prisma generate output (gitignored)
│   │   │   └── middleware/
│   │   │       ├── prisma-client.ts    # configurePrismaClient + prismaClient() request handler
│   │   │       └── require-case-state.ts # requireCaseState(...states) page guard (needs req.db)
│   │   ├── prisma-db-access-generator/ # Custom Prisma generator (emits db-access.sql)
│   │   ├── ccd-definition/     # JSON CCD case-type fixtures (consumed by ccd-client at import time)
│   │   ├── ccd-client/         # CCD data-store + RAS read/write — sibling concerns share a lib
│   │   │   ├── ccd.ts          # createCase, submitEvent (two-phase token+content per CCD's V2 API)
│   │   │   ├── role-resolver.ts # resolveRolesForCase (overloaded: all-cases at login, one-case post-write)
│   │   │   ├── role-writer.ts  # assignCaseRole (uses system-user IDAM token)
│   │   │   ├── refresh-roles.ts # refreshAllCaseRoles / refreshCaseRoles — write to session.caseRoles
│   │   │   └── http.ts         # buildAuthHeaders + ccdRequest + CcdClientError
│   │   ├── s2s/                # service-auth-provider client — TOTP-signed lease, memoised
│   │   ├── oidc/               # IDAM OIDC client + identity model + page guards
│   │   │   ├── client.ts       # setupOidcClient() — openid-client discovery + simulator seed
│   │   │   ├── system-user.ts  # getSystemUserToken() — IDAM password grant for system principal
│   │   │   ├── session-user.ts # CmsUser / CmsSession / deriveUserType — identity shape
│   │   │   └── middleware/
│   │   │       ├── set-user.ts     # setUser() — copies session.user onto req.user
│   │   │       └── require-role.ts # requireRole(...userTypes) page guard
│   │   └── xui-bridge/         # XUI handoff contract
│   │       ├── return-url.ts   # xuiCaseDetailsUrl() — build the XUI return URL after an event
│   │       └── middleware/
│   │           └── validate-expected-sub.ts # Identity-consistency check for XUI deep-links
│   ├── pages/                  # File-system-routed Express handlers via @hmcts-cft/simple-router
│   │   ├── _errors/            # forbidden / case-state-locked / unknown-event templates (underscore = template-only, not routed)
│   │   ├── (shared)/           # Cross-cutting routes shared by all user types:
│   │   │   ├── (login)/, (logout)/, (logged-out)/    # /login, /logout, /logged-out
│   │   │   ├── (oauth2-callback)/                    # /oauth2-callback — OIDC authorization-code exchange
│   │   │   ├── (accessibility-statement)/, (cookies)/ # /accessibility-statement, /cookies
│   │   │   └── cases/[caseRef]/event/[eventId]/      # XUI inbound deep-link dispatcher
│   │   ├── (caseworker)/       # /caseworker — holding page; workbasket body lands in ticket 11
│   │   ├── (solicitor)/        # /solicitor — holding page; case list lands in ticket 10
│   │   └── (citizen)/apply-to-join-hmcts/(start)/ # Holding page — journey lands in ticket 6
│   ├── assets/                 # SCSS + client TS, bundled by Vite into dist/assets/
│   └── locales/                # en/cy translations
├── test/
│   ├── integration/            # Vitest integration tests (require local Postgres)
│   └── e2e/                    # Playwright E2E tests + config
├── docs/
│   ├── PROJECT_SPECIFICATION.md
│   ├── ACCESS_CONTROL.md       # Three-gate access-control model (user / case / field)
│   ├── CASE_FIELD_ACCESS.md    # Gate 3 in depth — RLS policies + masking views
│   └── ticket-N/               # Per-ticket SPECIFICATION + PLAN
├── docker-compose.yml          # Postgres + Redis + CCD + IDAM-simulator + S2S
└── package.json
```

# Agent instructions

Claude must follow these instructions strictly when contributing code. Rules and conventions are mandatory. After implementing, Claude must review the diff to confirm full compliance.

## Rules

- **TypeScript**: strict mode; no `any`. Prisma 7 client types are the source of truth for model shapes.
- **Formatting**: Biome (`yarn format` before commits)
- **Linting**: Fix all Biome warnings (`yarn lint` / `yarn lint:fix`)
- **Module System**: ES modules exclusively — `"type": "module"` is set. Use `import`/`export`, never `require()`/`module.exports`.
- **Pinned dependencies**: Specific versions only (`"express": "5.2.1"`) — except peer dependencies.
- **Tests**: Write tests for all new features and bug fixes. Aim for >80% on business logic. Unit tests live next to source as `*.test.ts`. DB-backed tests live in `test/integration/` and end with `.test.ts`.
- **Colocate unit tests** with the code they test (e.g. `src/middleware/redis.ts` ↔ `src/middleware/redis.test.ts`).
- **Encapsulation**: Do not expose internal functions in order to test them.

## Authentication

OIDC authorization-code flow with PKCE against IDAM (the `rse-idam-simulator` locally, real IDAM in deployed environments). See `docs/ticket-3/SPECIFICATION.md` for the full design and the [Decentralised professional journeys PoC](https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys) for the XUI ↔ frontend contract this implements. The contract:

- `src/libs/oidc/client.ts` runs `openid-client` discovery at boot against `config.idam.issuer`. When the issuer is `localhost` it also seeds the three stub identities (`citizen@dev.local`, `recruiter@dev.local`, `hr@dev.local`) via `/testing-support/accounts`.
- `/login` redirects to IDAM's `/o/authorize` with PKCE. `/oauth2-callback` exchanges the code, calls `/o/userinfo`, derives `userType` from IDAM roles via `deriveUserType()`, and persists a `CmsUser` on the session. `/logout` destroys the session and chains to `/o/endSession` (short-circuits to `/logged-out` against the simulator — its endSession returns 404 despite being in the discovery doc).
- `req.user` is the single typed read site for identity. Handlers never reach into `req.session.user` outside `set-user.ts` and the `/oauth2-callback` handler.
- **Page guards** mount via the simple-router array convention: `export const GET = [requireRole("caseworker"), prismaClient(), handler]`. `requireRole` redirects anonymous → `/login?returnTo=...` and 403s on type mismatch. `requireCaseState` reads the case via `req.db` (RLS-scoped) and 409s when state isn't allowed.
- **XUI deep-link** at `/cases/[caseRef]/event/[eventId]` dispatches `ext:*` event ids to the right cms-template page. Inbound URLs may carry `?expected_sub=...`; `validateExpectedSub` (mounted globally) destroys the local session and forces re-auth on mismatch. `/login`, `/logout` and `/logged-out` are exempt from the check to avoid login loops.

## Database access control

This service enforces visibility and mutation **in Postgres**, not in the ORM. The three-gate model (user type → case access → field access) is documented at `docs/ACCESS_CONTROL.md`; the Postgres-side detail (RLS policies, masking views, audit triggers) lives in `docs/CASE_FIELD_ACCESS.md`. The contract:

- The runtime pool connects as the Postgres superuser. `withCase(user, caseId, fn)` opens a transaction, runs `SET LOCAL ROLE app_user`, and sets four session vars (`app.user_id`, `app.case_id`, `app.user_roles`, `app.party_ids`). RLS policies and audit triggers then do the work.
- **Per-request code** uses the scoped client via `req.db` (populated by the `prismaClient()` middleware). Never read or write case-scoped tables off the unscoped singleton.
- **Non-request code** (healthcheck, cron, scripts) uses `app.locals.unscopedDb`. If touching RLS-protected tables, wrap in `withBypass(fn)` to make the intent explicit (the pool is already a bypass role today, but a tighter prod role is on the roadmap).
- **Roles passed to `withCase`** are the union of (a) the user-type role derived from IDAM — `req.user.userType.toUpperCase()`, e.g. `CASEWORKER`/`SOLICITOR`/`CITIZEN` — and (b) the case roles read from `session.caseRoles[caseId]`, bracket-wrapped and **never numbered**: `[CREATOR]`/`[SPONSOR]`. Case roles carry capacity only; the bracket convention lets policies distinguish "any caseworker" from "the creator of this specific case" while keeping the database role-only. The case-role cache is populated by `refreshAllCaseRoles(req)` at login (from the `/oauth2-callback` handler) and `refreshCaseRoles(req, caseId)` after writes (after `createCase`, after granting the current user a new role). `prismaClient()` reads from the cache — no RAS call per request. Both helpers live in `src/libs/ccd-client/refresh-roles.ts`.
- **Party membership passed to `withCase`** is `parties: string[]` — the caller's `case_party.id` rows on this case, set as `app.party_ids`. *Which* sponsor a user is is service-owned data (`case_party`), not a role. `prismaClient()` resolves it with one indexed unscoped read (`caseParty.findMany({ caseId, userId })`) and exposes it as `req.parties`; `@row-party` policies gate on `party_id = ANY(app_parties())`. Empty list → deny-all for party-tagged rows. **Ordering invariant: party rows are committed before the RAS grant; on removal, the role is revoked before the party row is deleted.** See `docs/role-rework/SPECIFICATION.md`.

## Custom Prisma generator

`@hmcts-cft/prisma-db-access-generator` reads triple-slash annotations on models and fields in `prisma/schema.prisma` and emits `prisma/db-access.sql`. Annotations:

| Annotation | Where | Effect |
|---|---|---|
| `/// @case-scoped` | model | RLS policies (read/insert/update/delete) using `case_id = app_case()`; attach `audit_case_scoped_table` trigger. |
| `/// @case-scoped via=id` | model | Same, but compare `id = app_case()` (root case table). |
| `/// @row-role` | field | Appends `<col> = ANY(app_roles())` (capacity) to every policy on the model. At most one per model. |
| `/// @row-party` | field | Appends `<col> = ANY(app_parties())` (party membership) to every policy on the model. At most one per model; mutually exclusive with `@row-role`. |
| `/// @access ROLE:CRU[,ROLE2:R]` | field | Drives `column_role_access` seed, masking view (`<table>_v`), and INSTEAD OF UPDATE trigger. Letters `C`/`R`/`U`. |
| `/// @insert-with-check true` | model | Overrides the INSERT policy's `WITH CHECK` to literal `true`. Used by `case_event`. |
| `/// @no-audit` | model | Skip the audit trigger (used by `case_event` itself to avoid recursion). |

Editing the schema → `yarn db:generate` regenerates the SQL → `psql -f prisma/db-access.sql` applies it. `yarn db:migrate:dev` chains both. Output is idempotent.

## Conventions

**Module Ordering**:
- `const`s outside the scope of a function should be at the top (e.g. `const COOKIE_NAME = "cookie_name";`)
- Exported functions next
- Other functions in order of use
- Interfaces and types at the bottom

**Domain-driven folder structure**:
- Group by feature (e.g. `prisma-client/`, `ccd-client/`, `xui-bridge/`)
- Do not group by type (e.g. `models/`, `controllers/`, `services/`)
- Do not create generic folders (e.g. `utils/`, `helpers/`)
- Workspace-shaped concerns live under `src/libs/<feature>/` with their own `package.json`. App-level wiring lives under `src/middleware/` or `src/services/`.

**Keep types with the code that uses them**:
- Do not create a `types.ts` file
- Types should be in the same file as the code that uses them — or in the closest shared barrel if genuinely cross-cutting (e.g. `CmsUser`/`CmsSession` next to `stubOidc()`)

**Comments**:
- Explain *why*, not *what*
- Reference docs (`docs/ACCESS_CONTROL.md`, `docs/CASE_FIELD_ACCESS.md`, ticket SPECIFICATION/PLAN files) when the rationale lives there
- Keep them minimal

**Tests**:
- Use descriptive names following `should <expected behavior> when <condition>`
- Follow Arrange-Act-Assert
- Vitest for unit and integration. Playwright for E2E user journeys (`test/e2e/`).
- Unit tests mock the Prisma client and external services. Integration tests open real transactions against a local Postgres with `app_user` RLS rules applied.
- Generator tests under `src/libs/prisma-db-access-generator/src/` snapshot the emitted SQL against fixture schemas — update with `vitest -u` only when the change is intentional.

### Naming Conventions

**Database tables and fields** — singular, snake_case. Use Prisma `@@map` / `@map`:

```prisma
model Case {
  id        String   @id @default(uuid()) @db.Uuid
  reference String   @unique
  createdAt DateTime @default(now()) @map("created_at")

  @@map("case_data")     // `case` is a reserved SQL keyword — `case_data` instead
}
```

**TypeScript variables**: camelCase (`userId`, `caseId`, `xuiBaseUrl`). Booleans with `is`/`has`/`can`.

**Classes and interfaces**: PascalCase (`CmsUser`, `ScopedClient`). No `I` prefix.

**Constants**: SCREAMING_SNAKE_CASE (`HOLDING_PAGE`, `NOT_IMPLEMENTED`, `SIMULATOR_USERS`).

**Files and directories**: kebab-case (`prisma-client.ts`, `ccd-client/`).

**Workspace libs**: scoped under `@hmcts-cft/` (`@hmcts-cft/prisma-db-access-generator`, `@hmcts-cft/cft-ui-component-lib`).

**Postgres roles**: `app_user` (NOBYPASSRLS, runtime), `app_admin` (BYPASSRLS, admin only).

**Session vars**: `app.user_id`, `app.case_id`, `app.user_roles`, `app.party_ids`, `app.bypass_rls`.

## Principles

* **YAGNI**: Don't add speculative functionality. Always take the simplest approach.
* **Functional style**: prefer functions over classes. Use classes only when sharing state.
* **KISS**: avoid unnecessary complexity.
* **Immutable by default**: `const` over `let`; avoid mutations.
* **Side effects at the edges**: route handlers, middleware-`configureX` setup, and the audit trigger are the places where mutation is allowed. Pure helpers stay pure.
* **Database is the source of truth for access control**: never reimplement RLS in application code. If a query returns no rows for a user who should see data, the fix is in policies or session vars, not in TS.

## Performance Considerations

- Database indexes on frequently queried fields (case_id, case_id+role for row-role tables) are declared in `schema.prisma`
- One transaction per HTTP request (the `withCase` model) — pool size must reflect concurrent request count
- Role-resolution runs once per request; cache locally if it ever calls out over the network
- `STABLE` helper functions (`app_case`, `app_roles`, `role_can_column`) let the planner cache results within a query
- Monitor Prisma query logs via `DEBUG=prisma:query`

## Security Best Practices

- Validate all user input with Zod schemas at the page handler boundary
- Never accept role lists from the client — the application resolves them server-side from session/IDAM/RAS
- Audit log writes go through the trigger and cannot be skipped from application code
- Sensitive columns must carry `@access` annotations — defaulting to "everyone reads everything" is a regression
- Follow OWASP guidelines for web security
- `withBypass` call sites must be reviewable; keep them small and rare

## Debugging Tips

1. **A query returns zero rows for a user who should see data** — inspect `app.user_id`, `app.case_id`, `app.user_roles` for the failing transaction. `pg_stat_activity` shows live txn state.
2. **A masked column returns NULL when you expected a value** — check `column_role_access` and the user's `app.user_roles`. Use `role_can_column('<table>', '<col>', 'R')` directly in psql.
3. **A migration left the schema out of sync** — `yarn db:bootstrap && yarn db:migrate:dev` is the canonical reset path. SQL is idempotent.
4. **Generator emits unexpected SQL** — fixtures under `src/libs/prisma-db-access-generator/src/__fixtures__/` reproduce minimal cases; snapshots under `src/libs/prisma-db-access-generator/src/__snapshots__/` show expected output.
5. **Run commands from `apps/dtsse/cms-template/`** — this is not a monorepo root; scripts assume the project working directory.

## Communication Style

Be direct and straightforward. No cheerleading phrases like "that's absolutely right" or "great question." Tell the user when ideas are flawed, incomplete, or poorly thought through. Focus on practical problems and realistic solutions rather than being overly positive or encouraging.

Challenge assumptions, point out potential issues, and ask questions about implementation, scalability, and real-world viability. If something won't work, say so directly and explain why it has problems rather than just dismissing it.
