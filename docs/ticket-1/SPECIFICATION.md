# Ticket 1 — Data structures and extended Prisma generator/client

Lay the database foundation for everything else: the schema for cases and supporting tables, the SQL that enforces row- and column-level access, the audit trail, and the application-side wrapper that opens scoped transactions.

References: [`../PROJECT_SPECIFICATION.md`](../PROJECT_SPECIFICATION.md), [`../CASE_FIELD_ACCESS.md`](../CASE_FIELD_ACCESS.md).

## Goal

After this ticket, an engineer can:

1. Declare a new case-scoped table by adding an annotated Prisma model.
2. Run `yarn db:migrate:dev` and end up with the table, RLS policies, audit trigger, masking view, INSTEAD OF trigger, and column-grant seed all in place.
3. From a request handler, call `withCase({ id, roles }, caseId, db => …)` and have every read/write filtered and audited by Postgres.

No application journeys are wired in this ticket — only the substrate they will sit on. The existing `DeveloperApplication` model in `prisma/schema.prisma` is replaced by the new schema.

## Deliverables

### 1. Prisma schema (`prisma/schema.prisma` and `prisma/schema/*.prisma`)

Split the schema into one `.prisma` file per logical area under `prisma/schema/` (Prisma 7 multi-file mode), each holding the models below with the access-control annotations from `CASE_FIELD_ACCESS.md` § "Generating the boilerplate".

Models to define:

- **`Case`** (`case_data`) — root case row. `@case-scoped via=id`. Columns: `id`, `reference`, `state` (enum-backed text), `revision`, `createdAt`. Holds no PII directly — PII lives on `Applicant`/`Application`.
- **`Application`** (`application`) — `@case-scoped`. One-to-one with `Case`. Holds the questionnaire answers (previously-worked-at-HMCTS, dates, experience, etc.), `dateSubmitted`, optional `solicitorDetailsId`.
  - Column grants: `CREATOR:CRU` on every field; `SPONSOR_1:R` and `SPONSOR_2:R` on `experience` and the join key to `Applicant.firstName`/`lastName` only — DOB, address, employment history must be unreadable to sponsors. Exact field-by-field grants belong in the model annotations.
- **`Applicant`** (`applicant`) — `@case-scoped`. `firstName`, `lastName`, `dateOfBirth`, `email`, address columns inline or via `Address` relation.
  - Column grants: names readable to `CREATOR,SPONSOR_1,SPONSOR_2`; DOB and address readable to `CREATOR` only.
- **`Address`** (`address`) — `@case-scoped`. Line1/Line2/Town/Postcode. All columns gated to `CREATOR:CRU`.
- **`SolicitorDetails`** (`solicitor_details`) — `@case-scoped`. Firm name, SRA number, solicitor user id. `CREATOR:CRU` only.
- **`SupportingStatement`** (`supporting_statement`) — `@case-scoped` with `@row-role` on `role`. Per-row visibility by sponsor as worked through in `CASE_FIELD_ACCESS.md` § 2.
- **`Review`** (`review`) — `@case-scoped`. `outcome` (`APPROVED`|`REJECTED`), `outcomeReason`, `decidedAt`, `decidedByUserId`. Caseworker-only writes — enforced by user-role middleware (Ticket 3), not RLS.
- **`CcdCaseView`** (`ccd_case_view`) — `@case-scoped`. Mirror of fields kept in sync with CCD: `firstName`, `lastName`, `state`, `ccdRef`. Not a Postgres view — a real table that the CCD-sync code writes to.

Non-case-scoped tables (no `@case-scoped`):

- **`ColumnRoleAccess`** (`column_role_access`) — declared as data, populated by the generator. Schema as in `CASE_FIELD_ACCESS.md` § 3.
- **`CaseEvent`** (`case_event`) — audit log. Schema as in `CASE_FIELD_ACCESS.md` § Audit. RLS on `case_event` enabled with `case_id = app_case()` for SELECT, `WITH CHECK (true)` for INSERT (the trigger needs to insert from any session).

Enums:

- **`CaseState`** — `DRAFT`, `AWAITING_SPONSOR`, `AWAITING_REVIEW`, `APPROVED`, `REJECTED`.
- **`ReviewOutcome`** — `APPROVED`, `REJECTED`.

Conventions:

- All tables snake_case via `@@map` / `@map`.
- Primary keys are `uuid` (`@default(uuid()) @db.Uuid`), not cuid — the audit trigger casts `id` as `uuid`.
- Every case-scoped child carries `case_id uuid NOT NULL REFERENCES case_data(id) ON DELETE CASCADE` and indexes `(case_id)`.
- The existing `DeveloperApplication` model is removed.

### 2. Custom Prisma generator (`libs/prisma-db-access-generator/`)

New workspace library. Published only locally (no npm publish in this ticket — wired via `portal:` like `cft-ui-component-lib`).

Package layout:

```
libs/prisma-db-access-generator/
  package.json              # name: "@hmcts-cft/prisma-db-access-generator"
  tsconfig.json
  src/
    index.ts                # generatorHandler entry point
    parse-annotations.ts    # @case-scoped, @row-role, @access parsers
    emit-policies.ts
    emit-audit-trigger.ts
    emit-view.ts
    emit-instead-of-trigger.ts
    emit-column-seed.ts
  test/
    fixtures/
      basic.prisma          # one @case-scoped model
      row-role.prisma       # @case-scoped + @row-role
      column-access.prisma  # @case-scoped + @access
    emit.test.ts            # snapshot tests for each emitter
```

Annotations to implement (exact syntax per `CASE_FIELD_ACCESS.md` § "Annotations"):

| Annotation | Where | Effect |
|---|---|---|
| `/// @case-scoped` | model | RLS policies (read/insert/update/delete) using `case_id = app_case()`; attach `audit_case_scoped_table` trigger. |
| `/// @case-scoped via=id` | model | Same, but compare `id = app_case()`. |
| `/// @row-role` | field | Adds `<field> = ANY(app_roles())` to every policy on the model. |
| `/// @access ROLE:CRU,ROLE2:R` | field | Drives `column_role_access` seed, masking view (`<table>_v`), and INSTEAD OF UPDATE trigger. `C`/`U` checked on writes; `R` masks reads. |

Output: a single idempotent SQL file at `prisma/db-access.sql`. Every statement uses `DROP IF EXISTS … CREATE` / `CREATE OR REPLACE` / `DELETE … INSERT` so re-application is safe.

Generator-block registration in `schema.prisma`:

```prisma
generator dbAccess {
  provider = "@hmcts-cft/prisma-db-access-generator"
  output   = "../prisma/db-access.sql"
}
```

CI: a `lint` step (or pre-commit hook in a later ticket) runs `prisma generate` and fails if `prisma/db-access.sql` has uncommitted diffs. Out of scope for this ticket — but write the generator so its output is deterministic (stable model/field ordering, no timestamps in the SQL).

### 3. Bootstrap SQL (`prisma/bootstrap.sql`)

Hand-written, non-generated. Holds the things that exist once per database, not per table:

- `CREATE ROLE app_user NOBYPASSRLS LOGIN PASSWORD …` and `CREATE ROLE app_admin BYPASSRLS LOGIN PASSWORD …` (idempotent via `DO $$ BEGIN … EXCEPTION WHEN duplicate_object THEN NULL; END $$;`).
- Helper functions: `app_case()`, `app_roles()`, `app_bypass()`, `app_user()`, `role_can_column()` — definitions per `CASE_FIELD_ACCESS.md` § Concepts.
- Audit function `audit_case_scoped_table()` — per `CASE_FIELD_ACCESS.md` § Audit.
- `GRANT USAGE ON SCHEMA public TO app_user, app_admin;` plus default grants so the application role can SELECT/INSERT/UPDATE/DELETE on tables created later.
- `case_event` table creation + index (the generator does not own this table since it is referenced by the audit function and so must exist first).

Bootstrap is applied once per environment, before any generated SQL. Local dev: `psql -f prisma/bootstrap.sql` runs from `yarn deps:up` or a `db:bootstrap` script.

### 4. Scoped Prisma client (`src/main/services/case-scope.ts`)

Replaces the current `prisma.ts` pattern with a `withCase`/`withBypass` wrapper as per `CASE_FIELD_ACCESS.md` § "ORM-agnostic application layer".

API:

```ts
export type ScopedClient = Prisma.TransactionClient;

export function withCase<T>(
  user: { id: string; roles: string[] },
  caseId: string,
  fn: (db: ScopedClient) => Promise<T>
): Promise<T>;

export function withBypass<T>(fn: (db: ScopedClient) => Promise<T>): Promise<T>;
```

The existing `prisma.ts` keeps its singleton + pool/adapter setup; `case-scope.ts` consumes it. The connection pool runs as `app_user`. `withBypass` is the only place that sets `app.bypass_rls = 'true'`; it is **not** exported from the package's barrel — callers must import the named binding to make audit-able grep'ability easy.

Connection string: read POSTGRES_USER/PASSWORD from env (already there). A second pool or a connection string for `app_admin` is not needed in this ticket — migrations run via Prisma's own connection.

### 5. Middleware (`src/main/middleware/case-scope.ts`)

Express middleware that:

1. Reads `:caseId` from `req.params`.
2. Calls `resolveRolesForCase(req.user.id, caseId)` (stub — returns `[]` for now; Role Assignment Service integration lands in Ticket 3/4) and merges the result onto `req.user.roles`.
3. Opens a `withCase` transaction and attaches the scoped client to `req.db` for the rest of the request, awaiting `res` finish before committing.

`req.db` (not `res.locals.db`): `res.locals` is for view-rendering data, request-scoped server state belongs on `req`. Add an `express-serve-static-core` module augmentation declaring `Request.db?: ScopedClient`, as in `CASE_FIELD_ACCESS.md` § "Optional request middleware". Routes that need the scoped client read `req.db`; routes that don't (login pages, healthcheck) don't have it.

`resolveRolesForCase` is a placeholder this ticket — interface signature only, returns empty array. Later tickets fill it in.

### 6. `package.json` script changes

```jsonc
{
  "scripts": {
    "db:bootstrap":      "psql $DATABASE_URL -f prisma/bootstrap.sql",
    "db:generate":       "prisma generate",
    "db:migrate:dev":    "prisma migrate dev    && psql $DATABASE_URL -f prisma/db-access.sql",
    "db:migrate":        "prisma migrate deploy && psql $DATABASE_URL -f prisma/db-access.sql"
  }
}
```

A first-run engineer does `yarn deps:up && yarn db:bootstrap && yarn db:migrate:dev`.

### 7. Tests

- **Generator unit tests** (`libs/prisma-db-access-generator/test/emit.test.ts`) — snapshot tests against the three fixture schemas. Catch drift in emitted SQL.
- **Integration tests** (`test/db-access.integration.test.ts` under `cms-template/`) — Vitest, hits a local Postgres seeded by `bootstrap.sql` + generated SQL. Covers the verification checklist from `CASE_FIELD_ACCESS.md` § "Verification checklist", items 1–7 and 10. Items 8 (admin bypass) and 9 (ORM swap) are nice-to-have but not required.

## Out of scope

- Login flow, IDAM integration, role middleware, `requireRole` / `requireCaseState` — Ticket 3.
- The CCD case type and CCD client — Ticket 5.
- Any user-facing pages — Ticket 6+.
- Publishing `@hmcts-cft/prisma-db-access-generator` to npm.
- Performance benchmarking (item 10 of the verification checklist is just a sanity check; no SLA in this ticket).
- Migration of seed data from the existing `developer_application` table — there is nothing live to migrate.

## Acceptance

- `yarn db:bootstrap && yarn db:migrate:dev` on a clean Postgres produces all tables, policies, triggers, views, the column-grant seed, and the audit table.
- Re-running either command is a no-op (no errors, no schema drift).
- The verification checklist in `CASE_FIELD_ACCESS.md` passes for items 1–7 via the integration test suite.
- `withCase(...)` from a Vitest harness with three different role lists returns three different visible row sets on a seeded `supporting_statement` table (the worked example in `CASE_FIELD_ACCESS.md` § 2 reproduced as a test).
- A `CONTRIBUTOR` reading `case_data_v` sees `dateOfBirth` as `null`; updating it raises and the surrounding transaction rolls back including the audit row.
