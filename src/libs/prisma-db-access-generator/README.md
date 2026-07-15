# @hmcts-cft/prisma-db-access-generator

Custom Prisma generator. Reads triple-slash annotations on Prisma models and emits idempotent SQL for:

- Row-level security policies (case scope, optional role-tagged row scope)
- Audit triggers writing to `case_event`
- Column-masking views (`<table>_v`)
- INSTEAD OF UPDATE triggers that re-validate per-column writes
- `column_role_access` seed rows

Output is a single `db-access.sql` file, wrapped in `BEGIN; … COMMIT;`. Re-running is safe — every statement uses `CREATE OR REPLACE`, `DROP IF EXISTS … CREATE`, or `DELETE … INSERT`.

## Annotations

| Annotation                              | On    | Effect |
|-----------------------------------------|-------|--------|
| `/// @case-scoped`                      | model | RLS policies using `case_id = app_case()`; attach `audit_case_scoped_table` trigger. |
| `/// @case-scoped via=id`               | model | Same but compare `id = app_case()` (root case table). |
| `/// @row-role`                         | field | Adds `<col> = ANY(app_roles())` to every policy on the model. At most one per model. |
| `/// @row-party`                        | field | Adds `<col> = ANY(app_parties())` to every policy on the model. At most one per model; mutually exclusive with `@row-role`. |
| `/// @access ROLE:CRU[,ROLE2:R]`        | field | Drives `column_role_access` seed, masking view, and INSTEAD OF trigger. Letters `C`/`R`/`U`. |
| `/// @insert-with-check true`           | model | Overrides the INSERT policy's `WITH CHECK` clause to literal `true`. Used by `case_event`. |
| `/// @no-audit`                         | model | Skip the audit trigger on this table (avoid recursion when the table *is* the audit log). |

## Usage

Register in `schema.prisma`:

```prisma
generator dbAccess {
  provider = "@hmcts-cft/prisma-db-access-generator"
  output   = "../prisma/db-access.sql"
}
```

`prisma generate` will invoke the generator on every run.
