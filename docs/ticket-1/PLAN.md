# Plan — Implement Ticket 1 (cms-template data substrate)

## Context

Ticket 1 (`apps/dtsse/cms-template/docs/ticket-1/SPECIFICATION.md`) is the foundation ticket for the CMS demo. After it, an engineer can declare an annotated Prisma model and get a row- and column-secured table with audit and a `withCase()` wrapper, without writing any RLS SQL by hand.

The repo today has a single `DeveloperApplication` model, a Prisma singleton (`src/main/services/prisma.ts`), no migrations, no RLS, no bootstrap SQL, and no integration tests. Docker Postgres runs as superuser `hmcts` with trust auth.

This plan implements the substrate: bootstrap SQL, custom Prisma generator (`@hmcts-cft/prisma-db-access-generator`), the annotated multi-file schema, the `withCase`/`withBypass` wrapper, a case-scope middleware (defined but not yet mounted), and integration tests.

## Design decisions (confirmed)

- **Single `DATABASE_URL`, role switch in-transaction.** Pool connects as superuser `hmcts`. `withCase` opens a transaction and runs `SET LOCAL ROLE app_user` before the `set_config` calls — RLS applies for the duration of the transaction; the role reverts on `COMMIT`/`ROLLBACK`. `withBypass` skips the `SET ROLE` (superuser already bypasses RLS).
- **`CaseEvent` and `ColumnRoleAccess` are normal Prisma models.** `prisma migrate dev` creates them. The audit trigger function references `case_event` by name (resolved at call time, not creation time), so it can be defined in `bootstrap.sql` before the tables exist.
- **No change to `CmsUser`.** The audit only needs a user ID. `withCase` takes an anonymous `{ id: string; roles: string[] }` constructed by the case-scope middleware from `req.session.user.id` plus the result of `resolveRolesForCase(userId, caseId)`. `session.ts`, `stub-user.ts`, and `header-model.ts` are not touched in this ticket — they're concerned with page rendering, which is Ticket 3's territory.
- **Masking views**: generator emits `<table>_v` views for any model with `@access` annotations. The Prisma client maps each `@case-scoped` model to the **base table** (not the view) in ticket 1. Column masking is accessible via raw SQL against the view; integrating Prisma's `view` keyword for typed masked reads is deferred. This is a scope reduction vs the CASE_FIELD_ACCESS worked example; called out as a gap in the README so a later ticket revisits it.
- **One commit per concern (5 commits)**: generator lib, bootstrap.sql, schema replacement + first migration, scoped client + middleware, integration tests. Each independently reviewable.

## Files to create / modify

### Generator lib — `apps/dtsse/cms-template/libs/prisma-db-access-generator/`

Cloned from `libs/cft-ui-component-lib/` layout (ESM build via `tsc`).

| Path | Summary |
|---|---|
| `package.json` | `name: "@hmcts-cft/prisma-db-access-generator"`, `type: "module"`, `bin` entry pointing to `dist/index.js`. devDeps: `@prisma/generator-helper@7.8.0`, `typescript`, `vitest`, `@types/node`. `build: "tsc -p tsconfig.json && chmod +x dist/index.js"`. |
| `tsconfig.json` | Clone of `libs/cft-ui-component-lib/tsconfig.json` (ES2022, NodeNext, strict, outDir `dist`). |
| `src/index.ts` | `#!/usr/bin/env node` shebang. `generatorHandler({ onManifest, onGenerate })` from `@prisma/generator-helper`. Calls `emitSql(dmmf.datamodel.models)` and writes the result to `options.generator.output.value`. |
| `src/parse-annotations.ts` | Parses `model.documentation` / `field.documentation` for `@case-scoped [via=id]`, `@row-role`, `@access ROLE:CRU,...`, `@insert-with-check true`. Returns a typed AST. |
| `src/emit-policies.ts` | Per `@case-scoped` model: `ALTER TABLE … ENABLE RLS`, four `DROP POLICY IF EXISTS … CREATE POLICY` blocks. Honours `@row-role` (appends `AND <col> = ANY(app_roles())`), `via=id` (compares `id = app_case()` not `case_id = app_case()`), `@insert-with-check true` (overrides INSERT WITH CHECK to `true` — used by `CaseEvent`). |
| `src/emit-grants.ts` | `GRANT SELECT, INSERT, UPDATE, DELETE ON <table> TO app_user`. |
| `src/emit-audit-trigger.ts` | `DROP TRIGGER IF EXISTS audit_<table> … CREATE TRIGGER … audit_case_scoped_table()`. Skipped for `case_event` itself (avoid recursion — `audit_case_scoped_table` writes to `case_event`). |
| `src/emit-view.ts` | If model has any `@access R` fields, `CREATE OR REPLACE VIEW <table>_v AS SELECT …` with `CASE WHEN role_can_column(...) THEN <col> END AS <col>` for annotated fields and pass-through for the rest. Plus `GRANT SELECT, INSERT, UPDATE, DELETE ON <table>_v TO app_user`. |
| `src/emit-instead-of-trigger.ts` | If model has any `@access U` fields, `CREATE OR REPLACE FUNCTION <table>_v_update()` with one `IF NEW.x IS DISTINCT FROM OLD.x AND NOT role_can_column(...) THEN RAISE …` block per `U`-annotated field, then `UPDATE <table> SET <all-cols> WHERE id = OLD.id`. `DROP TRIGGER IF EXISTS <table>_v_iou … CREATE TRIGGER … INSTEAD OF UPDATE`. |
| `src/emit-column-seed.ts` | `DELETE FROM column_role_access WHERE table_name='<table>'; INSERT INTO column_role_access VALUES …` for every `(table, column, role, R\|U)` tuple. |
| `src/emit-sql.ts` | Orchestrates emission across models. Wraps output in `BEGIN; … COMMIT;`. Stable iteration order (DMMF source order). LF endings. Trailing newline. |
| `test/fixtures/basic.prisma` | One `@case-scoped` model with `case_id` and no `@access`/`@row-role`. |
| `test/fixtures/row-role.prisma` | Reproduces CASE_FIELD_ACCESS § 2 `SupportingStatement`. |
| `test/fixtures/column-access.prisma` | `@case-scoped via=id` with multiple `@access` fields covering R-only, U-only, and combined. |
| `test/emit.test.ts` | Snapshot tests: `getDMMF(schemaText)` from `@prisma/internals`, run `emitSql`, snapshot result. |
| `test/__snapshots__/emit.test.ts.snap` | Committed snapshots — updated with `vitest -u` when intentional. |
| `README.md` | Annotations reference + the one-line generator block. |

### cms-template Prisma layer — `apps/dtsse/cms-template/prisma/`

| Path | Action | Summary |
|---|---|---|
| `schema.prisma` | Delete | Replaced by multi-file schema. |
| `schema/base.prisma` | Create | `generator client`, `generator dbAccess` (provider `@hmcts-cft/prisma-db-access-generator`, output `../prisma/db-access.sql`), `datasource db { provider = "postgresql" }`. |
| `schema/case.prisma` | Create | `Case` (`@case-scoped via=id`, no PII columns), `Application`, `Applicant`, `Address`, `SolicitorDetails`. Enums `CaseState`, `ReviewOutcome`. Per-field `@access` annotations per spec § 1. |
| `schema/supporting.prisma` | Create | `SupportingStatement` with `@case-scoped` + `@row-role` on `role`. |
| `schema/review.prisma` | Create | `Review`. |
| `schema/ccd-view.prisma` | Create | `CcdCaseView`. |
| `schema/audit.prisma` | Create | `CaseEvent` (`@case-scoped` with `@insert-with-check true`; trigger skipped on this table), `ColumnRoleAccess` (no annotations — plain config table). |
| `bootstrap.sql` | Create | Idempotent. Roles: `app_user NOBYPASSRLS LOGIN`, `app_admin BYPASSRLS LOGIN` via `DO $$ EXCEPTION WHEN duplicate_object`. Helper functions `app_case()`, `app_roles()`, `app_bypass()`, `app_user()`, `role_can_column()` via `CREATE OR REPLACE FUNCTION`. Audit function `audit_case_scoped_table()` (references `case_event` by name — fine, resolved at call time). `GRANT USAGE ON SCHEMA public TO app_user, app_admin`. `ALTER DEFAULT PRIVILEGES … GRANT SELECT, INSERT, UPDATE, DELETE … TO app_user` so tables created later inherit grants. |
| `db-access.sql` | Create (generated, committed) | Output of `prisma generate`. Wrapped in `BEGIN; … COMMIT;`. |
| `migrations/<ts>_initial/migration.sql` | Create (generated, committed) | First Prisma migration capturing all tables. |

### cms-template app layer — `apps/dtsse/cms-template/src/main/`

| Path | Action | Summary |
|---|---|---|
| `services/prisma.ts` | Modify | Keep singleton + `PrismaPg` adapter + `pg.Pool`. Pool still reads `DATABASE_URL` (unchanged). Drop the `?sslmode=require` line on the local fallback — adapter doesn't need it. |
| `services/case-scope.ts` | Create | Exports `ScopedClient = Prisma.TransactionClient`, `withCase(user: { id: string; roles: string[] }, caseId: string, fn: (db: ScopedClient) => Promise<T>): Promise<T>`, and `withBypass(fn)`. `withCase` opens `prisma.$transaction`, runs `SET LOCAL ROLE app_user`, then three `set_config` calls (`app.user_id`, `app.case_id`, `app.user_roles`), then `fn(tx)`. `withBypass` opens `$transaction`, runs `set_config('app.bypass_rls', 'true', true)` (no `SET ROLE`), then `fn(tx)`. Docstrings warn against using the un-tx'd `prisma` inside the callback. |
| `services/role-resolver.ts` | Create | `resolveRolesForCase(userId: string, caseId: string): Promise<string[]>` — stub returns `[]`. Interface only; later tickets fill in. |
| `services/developer-application-service.ts` | Delete | Replaced. |
| `services/developer-application-validation.ts` | Delete | Replaced. |
| `middleware/case-scope.ts` | Create | Express middleware. Reads `:caseId` from `req.params` and `userId` from `req.session.user?.id`. Calls `resolveRolesForCase(userId, caseId)`. Builds an anonymous `{ id: userId, roles }` object, opens `withCase`, attaches scoped client to `req.db`, awaits `res.on('finish')` before resolving the transaction. Module augmentation: `declare module "express-serve-static-core" { interface Request { db?: ScopedClient } }`. **Not mounted in `app.ts` this ticket** — middleware exists but no route uses it yet. |
| `app.ts:46-47` | Untouched | Healthcheck `prisma.$queryRaw` call survives as-is. `stub-user.ts`, `header-model.ts`, `session.ts` are untouched — they're page-rendering concerns from earlier scaffold and Ticket 3 will revisit them. |

### cms-template config — `apps/dtsse/cms-template/`

| Path | Action | Summary |
|---|---|---|
| `package.json` | Modify | Add `"@hmcts-cft/prisma-db-access-generator": "portal:./libs/prisma-db-access-generator"` to `dependencies`. New scripts: `db:bootstrap`, `db:migrate:dev`, `db:migrate`, `test:integration`. |
| `prisma.config.ts` | Modify | `schema: path.join(__dirname, "prisma", "schema")` (folder, not file). Drop `?sslmode=require` from the local fallback line. |
| `vitest.config.ts` | Modify | `exclude: [..., "**/*.integration.test.ts"]`. |
| `vitest.integration.config.ts` | Create | Includes only `**/*.integration.test.ts`. `globalSetup` probes Postgres with a `SELECT 1`; fails loudly if unavailable (no silent skip — acceptance criteria depend on these tests passing). |
| `test/db-access.integration.test.ts` | Create | Six cases mapping `CASE_FIELD_ACCESS.md` § "Verification checklist" items 1–7. Each test opens its own transaction with a chosen `app.user_id` / `app.case_id` / `app.user_roles`, asserts, rolls back. Uses both a `pg.Pool` as `hmcts` (setup/teardown) and a `pg.Pool` as `hmcts` with `SET ROLE app_user` per txn (assertions). |
| `README.md` | Modify | First-run section: `yarn deps:up && yarn db:bootstrap && yarn db:migrate:dev`. Note: column masking via the Prisma client is not yet wired — masked reads require `$queryRaw` against `<table>_v`. |

## Implementation steps (commit boundaries)

1. **Generator lib** — full lib + unit tests + snapshots. No consumer wiring. `yarn workspace @hmcts-cft/prisma-db-access-generator build && test` passes in isolation.
2. **Bootstrap SQL + `db:bootstrap` script + README first-run** — `bootstrap.sql` runnable against a clean Postgres without any Prisma involvement. Idempotent on re-run.
3. **Schema replacement + first migration + generated `db-access.sql`** — delete old schema and dev-application service/validation files. Add multi-file schema under `prisma/schema/`. Add portal dep to `cms-template/package.json`. Run `prisma migrate dev --name initial` and commit the migration + `db-access.sql`. Update `prisma.config.ts` to point at the schema folder.
4. **Scoped client + case-scope middleware + role-resolver stub** — wires the application substrate. Middleware defined but not mounted. `session.ts`/`stub-user.ts`/`header-model.ts` untouched.
5. **Integration tests** — `vitest.integration.config.ts`, `test:integration` script, six integration cases. CI green against the docker Postgres.

## Reusable existing patterns

- **Workspace lib build** — `libs/cft-ui-component-lib/{package.json,tsconfig.json}` is the template for the new generator lib. Same `portal:` reference pattern in `cms-template/package.json`.
- **Prisma singleton + adapter** — `src/main/services/prisma.ts:1-24` stays; `case-scope.ts` calls `prisma.$transaction` on it. No new pool.
- **Express middleware mounting** — `src/main/app.ts:79-80` shows how `stubUserMiddleware()` and `headerModelMiddleware()` are wired. The case-scope middleware follows the same shape but is not mounted yet (no consuming routes in scope).
- **`@prisma/generator-helper`** — `generatorHandler({ onManifest, onGenerate })` is the canonical entrypoint per `apps/dtsse/expressjs-monorepo-template/libs/postgres-prisma/` and `node_modules/@prisma/generator-helper/dist/`.

## Verification

From `apps/dtsse/cms-template/` on a clean checkout:

```bash
yarn install
yarn workspace @hmcts-cft/prisma-db-access-generator build
yarn deps:up                                  # start docker
yarn db:bootstrap                             # roles, helpers, audit fn
yarn db:migrate:dev                           # prisma migrate dev + apply db-access.sql
yarn db:generate                              # idempotency: db-access.sql unchanged
git diff --exit-code prisma/db-access.sql     # determinism: zero diff
yarn test                                     # generator unit + snapshot tests
yarn test:integration                         # six DB integration cases
yarn db:bootstrap                             # idempotency: re-run no-ops
yarn db:migrate:dev                           # idempotency: re-run no-ops
```

All commands exit 0 and `git status` is clean → acceptance met.
