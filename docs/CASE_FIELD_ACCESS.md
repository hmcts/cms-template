# Case + field access (gate 3)

How row-level and field-level access is enforced for this service — the third of the three gates documented in [`ACCESS_CONTROL.md`](ACCESS_CONTROL.md). Gates 1 (user type) and 2 (case access) run before this one; everything below assumes they have already passed.

Two properties matter:

- **Visibility** — given a user and a case, what rows and columns can they see?
- **Mutation** — what can they write, and what does the audit trail look like?

Both are enforced **in Postgres**, not in the ORM. The application's job is small: open a transaction, set a few session variables, and run normal SQL. Prisma is a convenience layer on top; swapping it for Drizzle, Knex, or raw `pg` would not weaken the model.

**Access control is role-only.** Policies never reference user identity. The application resolves the user's roles for the current case before opening the transaction, hands those roles to the database via a session variable, and the database trusts that list. User identity appears in the audit trail (so we know who did what) but plays no part in deciding *what* a request can see.

**Role naming convention.** The role list contains two textual flavours: IDAM-derived user-type roles in `SCREAMING_SNAKE` (`CITIZEN`, `SOLICITOR`, `CASEWORKER`) and case roles wrapped in brackets (`[CREATOR]`, `[SPONSOR]`). Case roles are **capacity only and never numbered**. The database doesn't know the difference — both are just strings the policies compare against. The bracket is a textual signal for humans reading SQL, the `column_role_access` seed, and audit logs. See [`ACCESS_CONTROL.md`](ACCESS_CONTROL.md) for how the halves are produced.

**Party membership is separate from roles.** *Which* party a user is on a case (which sponsor, which defendant) is not a role — it's the id of a `case_party` row, passed to the database as `app.party_ids` and consumed by `@row-party` policies. Party identity must never be encoded in role names (see [`role-rework/SPECIFICATION.md`](role-rework/SPECIFICATION.md)).

This document covers three scenarios in increasing depth:

1. **Row-level access by case scope** — a row belongs to a case; the application has authorised the user for that case before passing its id to the database. The `case_data` table.
2. **Row-level access by party-tagged children** — a one-to-many child table where each row is tagged with a *party* id, and the user only sees rows tagged with a party they hold on the case. Worked through with `supporting_statement`. (`@row-role` still exists for *capacity*-tagged rows — see the subsection at the end of scenario 2.)
3. **Column-level access** — within a row, some columns are visible to one role and not another. Worked through with `case_data.date_of_birth`.

Each builds on the same primitive: a tiny set of session variables, RLS policies that read them, and audit triggers that fire regardless of how the write was issued.

## Concepts

### Session variables

Set once at the start of every request, scoped to the transaction.

| Setting | Purpose | Used by |
|---|---|---|
| `app.case_id` | The case being acted on. Every policy on a case-scoped table filters by this. | RLS policies |
| `app.user_roles` | Comma-separated list of roles (capacity) the user holds on `app.case_id`. The application resolves this from session / IDAM / role-assignment service before the request. | RLS policies |
| `app.party_ids` | Comma-separated list of `case_party.id` uuids the user holds on `app.case_id`. Resolved from the service-owned `case_party` table. Empty → deny-all for party-tagged rows. | `@row-party` policies |
| `app.user_id` | The requesting user's identifier. **Not** referenced by any policy — used only by the audit trigger to record the actor. | Audit trigger |
| `app.bypass_rls` | `'true'` disables scoping. Set only by admin / cron paths. | RLS policies |

Set with `set_config(name, value, is_local := true)` inside an explicit transaction. `is_local = true` ties the value to the transaction; commit or rollback clears it. PgBouncer in transaction-pooling mode preserves these correctly because the entire `BEGIN…COMMIT` runs on one backend connection.

If `app.case_id` is unset, every comparison fails and queries return zero rows. If `app.user_roles` is unset, the role-membership tests have nothing to match and queries return zero rows. The safe default is "denied".

### Postgres roles

- `app_user` (`NOBYPASSRLS`, default): the application connects as this. Every read and write goes through policies.
- `app_admin` (`BYPASSRLS`): migrations and scheduled jobs. No policy check. Used sparingly.

### Helper functions

```sql
CREATE OR REPLACE FUNCTION app_case() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.case_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app_roles() RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(NULLIF(current_setting('app.user_roles', true), ''), ','),
    ARRAY[]::text[]
  )
$$;

-- The caller's case_party row ids on app.case_id. Empty/unset → deny-all for
-- party-tagged rows, so a [SPONSOR] capacity grant with no party row sees none.
CREATE OR REPLACE FUNCTION app_parties() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(NULLIF(current_setting('app.party_ids', true), ''), ',')::uuid[],
    ARRAY[]::uuid[]
  )
$$;

CREATE OR REPLACE FUNCTION app_bypass() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true) = 'true', false)
$$;

-- Audit only — never called from a policy.
CREATE OR REPLACE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;
```

`STABLE` lets the planner cache results within a query — important because policies invoke these on every row.

## Role *and party* resolution live in the application

The database knows roles and party ids but not users. The application resolves two things before opening the transaction:

- **Capacity** — "for this user, on this case, what roles do they hold?" → `app.user_roles`. Sources: a role-assignment service (RAS), IDAM, session state.
- **Party membership** — "which party on this case is this user?" → `app.party_ids`. Source: the **service-owned `case_party` table**, read unscoped per request (one indexed `(caseId, userId)` lookup). This is local truth, not RAS.

Whatever the sources, the application produces two `string[]`s and passes both to `withCase()`. The database does not read or join against any user-to-role or user-to-party table from a policy; `case_party` is queried by the application *before* the transaction and its ids handed in via `app.party_ids`. Policies compare `party_id = ANY(app_parties())` — they never join `case_party` themselves. If you keep a `case_user_role` table, it exists for application convenience only (workbasket queries, role admin) and is **not** consulted by RLS policies.

This separation means:

- The DB layer is identity-free — easier to reason about, easier to swap ORMs.
- The application can apply non-trivial logic (combine roles from multiple sources, downgrade for impersonation, etc.) without touching SQL.
- Audit still names the actor, because `app.user_id` is set alongside the roles.

## Base schema

```sql
CREATE TABLE case_data (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference     text UNIQUE NOT NULL,
  state         text NOT NULL,
  revision      bigint NOT NULL DEFAULT 0,
  first_name    text,
  last_name     text,
  date_of_birth date,
  created_at    timestamptz NOT NULL DEFAULT now()
);
```

## Audit

Every successful write to a case-scoped table produces a row in `case_event`, in the same transaction. The trigger is the only place `app.user_id` is read.

```sql
CREATE TABLE case_event (
  id            bigserial PRIMARY KEY,
  case_id       uuid NOT NULL REFERENCES case_data(id),
  revision      bigint NOT NULL,
  event_id      text NOT NULL,                    -- '<table>.<op>'
  actor         uuid NOT NULL,
  actor_roles   text[] NOT NULL,
  actor_parties uuid[] NOT NULL,                   -- app.party_ids at write time
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  table_name    text NOT NULL,
  op            char(1) NOT NULL CHECK (op IN ('I','U','D')),
  row_id        uuid NOT NULL,
  before        jsonb,
  after         jsonb
);
CREATE INDEX ON case_event (case_id, revision);

CREATE OR REPLACE FUNCTION audit_case_scoped_table() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_case_id  uuid;
  v_row_id   uuid;
  v_before   jsonb;
  v_after    jsonb;
  v_revision bigint;
BEGIN
  v_before := CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_after  := CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_case_id := coalesce((v_after->>'case_id')::uuid, (v_before->>'case_id')::uuid);
  v_row_id  := coalesce((v_after->>'id')::uuid, (v_before->>'id')::uuid);

  UPDATE case_data SET revision = revision + 1
  WHERE id = v_case_id
  RETURNING revision INTO v_revision;

  INSERT INTO case_event (
    case_id, revision, event_id, actor, actor_roles, actor_parties,
    table_name, op, row_id, before, after
  )
  VALUES (
    v_case_id, v_revision,
    TG_TABLE_NAME || '.' || left(TG_OP, 1),
    coalesce(app_user(), '00000000-0000-0000-0000-000000000000'::uuid),
    app_roles(),
    app_parties(),
    TG_TABLE_NAME, left(TG_OP, 1),
    v_row_id, v_before, v_after
  );
  RETURN coalesce(NEW, OLD);
END;
$$;
```

`actor` is the user id (forensic question: "who did this?"). `actor_roles` records the capacity active at the time of the write ("in what capacity?"); `actor_parties` records which party (`app.party_ids`) they acted as ("as which party?") — the two together recover what the old numbered roles gave for free. All three come from session vars.

Attach the trigger per case-scoped table:

```sql
CREATE TRIGGER audit_case_data
AFTER INSERT OR UPDATE OR DELETE ON case_data
FOR EACH ROW EXECUTE FUNCTION audit_case_scoped_table();
```

## 1. Row-level access by case scope — `case_data`

The simplest pattern. A row is scoped to one case; the application has already authorised the user for that case before passing the id in.

```sql
ALTER TABLE case_data ENABLE ROW LEVEL SECURITY;

CREATE POLICY case_data_read ON case_data FOR SELECT
USING (app_bypass() OR id = app_case());

CREATE POLICY case_data_update ON case_data FOR UPDATE
USING       (app_bypass() OR id = app_case())
WITH CHECK  (app_bypass() OR id = app_case());

CREATE POLICY case_data_delete ON case_data FOR DELETE
USING (app_bypass() OR id = app_case());

CREATE POLICY case_data_insert ON case_data FOR INSERT
WITH CHECK (app_bypass() OR id = app_case());

ALTER TABLE case_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY case_event_read ON case_event FOR SELECT
USING (app_bypass() OR case_id = app_case());
CREATE POLICY case_event_insert ON case_event FOR INSERT WITH CHECK (true);
```

There is no per-role gate on the case row itself — the assumption is that if the application has set `app.case_id`, it has already decided the user belongs there. The role-level filtering happens on the data hung off the case: `supporting_statement`, columns of `case_data`, etc.

Note: `case` is a reserved SQL keyword, hence `case_data`.

## 2. Row-level access by party-tagged children — `supporting_statement`

The interesting pattern, and the one that motivates this doc. A case has multiple supporting statements; each statement is tagged with a **party** id (a `case_party` row). A user sees only the statements whose party id appears in `app.party_ids` — i.e. the parties *they* are on this case. Capacity (`[SPONSOR]`) gets them through the page guard; party membership decides *which* statement is theirs.

### Schema

```sql
CREATE TABLE case_party (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id  uuid NOT NULL REFERENCES case_data(id) ON DELETE CASCADE,
  role     text NOT NULL,                          -- 'SPONSOR'
  rank     int  NOT NULL,                          -- display slot (1, 2, …)
  user_id  text NOT NULL,                          -- IDAM uid of the member
  UNIQUE (case_id, role, rank),
  UNIQUE (case_id, role, user_id)                  -- one slot per user per case
);

CREATE TABLE supporting_statement (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id    uuid NOT NULL REFERENCES case_data(id) ON DELETE CASCADE,
  party_id   uuid NOT NULL REFERENCES case_party(id) ON DELETE CASCADE,
  content    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (case_id, party_id)                        -- one statement per party
);
CREATE INDEX ON supporting_statement (case_id);
CREATE INDEX ON supporting_statement (case_id, party_id);
```

The `party_id` column on each row is what makes this row-level rather than case-level: visibility depends not just on which case, but on which *party* the user is on that case. `case_party` is the service-owned index of who holds which slot; the application reads it before the transaction and hands the caller's ids in as `app.party_ids`. Policies never join `case_party` — they compare against `app_parties()`.

### Policy

```sql
ALTER TABLE supporting_statement ENABLE ROW LEVEL SECURITY;

CREATE POLICY supporting_statement_read ON supporting_statement FOR SELECT
USING (
  app_bypass() OR (
    case_id = app_case()
    AND party_id = ANY(app_parties())
  )
);

CREATE POLICY supporting_statement_insert ON supporting_statement FOR INSERT
WITH CHECK (
  app_bypass() OR (
    case_id = app_case()
    AND party_id = ANY(app_parties())
  )
);

CREATE POLICY supporting_statement_update ON supporting_statement FOR UPDATE
USING      (app_bypass() OR (case_id = app_case() AND party_id = ANY(app_parties())))
WITH CHECK (app_bypass() OR (case_id = app_case() AND party_id = ANY(app_parties())));

CREATE POLICY supporting_statement_delete ON supporting_statement FOR DELETE
USING (app_bypass() OR (case_id = app_case() AND party_id = ANY(app_parties())));

CREATE TRIGGER audit_supporting_statement
AFTER INSERT OR UPDATE OR DELETE ON supporting_statement
FOR EACH ROW EXECUTE FUNCTION audit_case_scoped_table();
```

Two clauses: the row's case must match the session's case, *and* the row's party must be one the caller holds. The first guards against forged case ids; the second is the party-level filter. Note this is default-deny: a `[SPONSOR]` capacity grant with an empty `app.party_ids` matches no rows.

### Seed and demonstration

```sql
\c - app_admin

INSERT INTO case_data (id, reference, state, first_name, last_name, date_of_birth) VALUES
  ('11111111-1111-1111-1111-111111111111', 'CASE-A', 'Draft', 'Pat', 'Morgan', '1980-01-15');

-- Two sponsor parties. Which sponsor a user is = which case_party row is theirs.
INSERT INTO case_party (id, case_id, role, rank, user_id) VALUES
  ('pppppppp-pppp-pppp-pppp-pppppppppp01', '11111111-1111-1111-1111-111111111111', 'SPONSOR', 1, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('pppppppp-pppp-pppp-pppp-pppppppppp02', '11111111-1111-1111-1111-111111111111', 'SPONSOR', 2, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

INSERT INTO supporting_statement (id, case_id, party_id, content) VALUES
  ('ssssssss-ssss-ssss-ssss-ssssssssss01', '11111111-1111-1111-1111-111111111111', 'pppppppp-pppp-pppp-pppp-pppppppppp01', 'First sponsor: I have known Pat for ten years…'),
  ('ssssssss-ssss-ssss-ssss-ssssssssss02', '11111111-1111-1111-1111-111111111111', 'pppppppp-pppp-pppp-pppp-pppppppppp02', 'Second sponsor: I worked with Pat at…');

\c - app_user

-- Alice's request: the app resolved her case_party id (party 1) from case_party.
BEGIN;
  SELECT set_config('app.user_id',    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', 'CITIZEN,[SPONSOR]',                     true);
  SELECT set_config('app.party_ids',  'pppppppp-pppp-pppp-pppp-pppppppppp01',  true);

  SELECT left(content, 30) AS content FROM supporting_statement;
  --           content
  -- -------------------------------
  --  First sponsor: I have known…
  -- (1 row)
COMMIT;

-- Bob's request: the app resolved his case_party id (party 2).
BEGIN;
  SELECT set_config('app.user_id',    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', 'CITIZEN,[SPONSOR]',                     true);
  SELECT set_config('app.party_ids',  'pppppppp-pppp-pppp-pppp-pppppppppp02',  true);

  SELECT left(content, 30) AS content FROM supporting_statement;
  --           content
  -- -------------------------------
  --  Second sponsor: I worked with…
  -- (1 row)
COMMIT;

-- A [SPONSOR] grant with NO party row (empty app.party_ids) — deny by default.
BEGIN;
  SELECT set_config('app.user_id',    'cccccccc-cccc-cccc-cccc-cccccccccccc', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', 'CITIZEN,[SPONSOR]',                     true);
  SELECT set_config('app.party_ids',  '',                                     true);

  SELECT count(*) FROM supporting_statement;
  --  count
  -- -------
  --      0
  -- (1 row)
COMMIT;
```

### Joining from `case_data`

When you join `case_data → supporting_statement`, the policy on the child table filters the join automatically. There is no `WHERE` clause in the application's SQL related to the party; the planner inlines the policy as if it were one.

```sql
BEGIN;
  SELECT set_config('app.user_id',    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', 'CITIZEN,[SPONSOR]',                     true);
  SELECT set_config('app.party_ids',  'pppppppp-pppp-pppp-pppp-pppppppppp01',  true);

  SELECT cd.reference, left(ss.content, 30) AS content
  FROM case_data cd
  LEFT JOIN supporting_statement ss ON ss.case_id = cd.id
  WHERE cd.id = '11111111-1111-1111-1111-111111111111';

  --  reference |           content
  -- -----------+-------------------------------
  --  CASE-A    | First sponsor: I have known…
  -- (1 row)
COMMIT;
```

Two rows exist in `supporting_statement` for this case. The join returns only the one Alice's party membership allows her to see.

### Prisma model

```prisma
model SupportingStatement {
  id        String    @id @default(uuid()) @db.Uuid
  caseId    String    @map("case_id") @db.Uuid
  /// @row-party
  partyId   String    @map("party_id") @db.Uuid
  content   String
  createdAt DateTime  @default(now()) @map("created_at")
  case      Case      @relation(fields: [caseId], references: [id], onDelete: Cascade)
  party     CaseParty @relation(fields: [partyId], references: [id], onDelete: Cascade)

  @@unique([caseId, partyId])
  @@index([caseId])
  @@index([caseId, partyId])
  @@map("supporting_statement")
}
```

Prisma has no idea this table is access-controlled. The model looks ordinary; the `@row-party` annotation tells the generator to add `party_id = ANY(app_parties())` to every policy.

### Prisma usage

```ts
export const GET = async (req: Request, res: Response) => {
  // roles (capacity) + parties (membership) resolved by prismaClient() before withCase.
  const result = await req.dbTx((db) =>
    db.case.findUnique({
      where: { id: req.caseId },
      include: { supportingStatements: true }
    })
  );
  res.json(result);
};
```

Alice's response (`app.party_ids = 'pppp…01'`):

```json
{
  "id": "...",
  "reference": "CASE-A",
  "supportingStatements": [
    { "id": "...", "partyId": "pppp…01", "content": "First sponsor: I have known…" }
  ]
}
```

Bob's response (`app.party_ids = 'pppp…02'`):

```json
{
  "id": "...",
  "reference": "CASE-A",
  "supportingStatements": [
    { "id": "...", "partyId": "pppp…02", "content": "Second sponsor: I worked with…" }
  ]
}
```

Same call, same client, same database — different visible data driven by the party ids the application supplied. The RLS policy on `supporting_statement` does the work whether Prisma executes the relation as a separate query or a JOIN — policies apply per row at the planner level.

### Writes through the relation

```ts
await req.dbTx((db) =>
  db.supportingStatement.upsert({
    where: { caseId_partyId: { caseId: req.caseId, partyId: req.parties[0] } },
    update: { content: "…" },
    create: { caseId: req.caseId, partyId: req.parties[0], content: "…" }
  })
);
```

If `req.parties[0]` isn't in `app.party_ids`, the INSERT/UPDATE policy denies the row, Prisma raises an error, and nothing is written. The audit row is *not* created because the write never happened.

### `@row-role` still exists — for capacity-tagged rows

`@row-party` is the right tool when *identity* (which sponsor) decides visibility. When *capacity* decides it — e.g. a caseworker-only notes table where any `CASEWORKER` sees every note — `@row-role` is still correct: it appends `<col> = ANY(app_roles())` instead of `= ANY(app_parties())`. The two are mutually exclusive on a model (the generator errors if both are present).

## 3. Column-level access — `case_data.date_of_birth`

The next layer in. Suppose `case_data` has `first_name`, `last_name`, `date_of_birth`. We want:

- Both `[CREATOR]` and `[CONTRIBUTOR]` can see `first_name` and `last_name`.
- Only `[CREATOR]` can see `date_of_birth`.

Postgres RLS is row-level only. Column-level access is implemented by **declaring the grants as data, then routing all reads through a view that masks columns with `CASE WHEN`.** Writes are routed back to the table through an `INSTEAD OF` trigger that re-validates each column.

### Declare column grants as data

```sql
CREATE TABLE column_role_access (
  table_name  text NOT NULL,
  column_name text NOT NULL,
  role        text NOT NULL,
  crud        char(1) NOT NULL CHECK (crud IN ('R','U')),
  PRIMARY KEY (table_name, column_name, role, crud)
);

INSERT INTO column_role_access VALUES
  -- both roles read names
  ('case_data', 'first_name',    '[CREATOR]',     'R'),
  ('case_data', 'first_name',    '[CONTRIBUTOR]', 'R'),
  ('case_data', 'last_name',     '[CREATOR]',     'R'),
  ('case_data', 'last_name',     '[CONTRIBUTOR]', 'R'),
  -- only [CREATOR] sees DOB
  ('case_data', 'date_of_birth', '[CREATOR]',     'R'),
  -- writes: [CONTRIBUTOR] can update names; [CREATOR] can update everything
  ('case_data', 'first_name',    '[CONTRIBUTOR]', 'U'),
  ('case_data', 'last_name',     '[CONTRIBUTOR]', 'U'),
  ('case_data', 'first_name',    '[CREATOR]',     'U'),
  ('case_data', 'last_name',     '[CREATOR]',     'U'),
  ('case_data', 'date_of_birth', '[CREATOR]',     'U');
```

A single helper checks "is any role in `app.user_roles` granted this column for this CRUD?":

```sql
CREATE OR REPLACE FUNCTION role_can_column(
  p_table text, p_column text, p_crud char(1)
) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app_bypass() OR EXISTS (
    SELECT 1
    FROM column_role_access cra
    WHERE cra.table_name  = p_table
      AND cra.column_name = p_column
      AND cra.crud        = p_crud
      AND cra.role        = ANY(app_roles())
  )
$$;
```

Column access doesn't depend on which case — the same role grants the same columns everywhere — so this helper takes no `case_id`.

### Reads — a masking view

```sql
CREATE OR REPLACE VIEW case_data_v AS
SELECT
  id,
  reference,
  state,
  revision,
  created_at,
  CASE WHEN role_can_column('case_data', 'first_name',    'R') THEN first_name    END AS first_name,
  CASE WHEN role_can_column('case_data', 'last_name',     'R') THEN last_name     END AS last_name,
  CASE WHEN role_can_column('case_data', 'date_of_birth', 'R') THEN date_of_birth END AS date_of_birth
FROM case_data;

GRANT SELECT ON case_data_v TO app_user, app_admin;
```

The view reads `case_data` — which is RLS-protected — so row-level filtering still applies. Column masking layers on top via `CASE WHEN`.

Demo:

```sql
\c - app_user

-- Alice ([CREATOR]) — sees DOB
BEGIN;
  SELECT set_config('app.user_id',    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', '[CREATOR]',                              true);

  SELECT first_name, last_name, date_of_birth FROM case_data_v;
  --  first_name | last_name | date_of_birth
  -- ------------+-----------+---------------
  --  Pat        | Morgan    | 1980-01-15
COMMIT;

-- Bob ([CONTRIBUTOR]) — DOB is masked to NULL
BEGIN;
  SELECT set_config('app.user_id',    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
  SELECT set_config('app.case_id',    '11111111-1111-1111-1111-111111111111', true);
  SELECT set_config('app.user_roles', '[CONTRIBUTOR]',                          true);

  SELECT first_name, last_name, date_of_birth FROM case_data_v;
  --  first_name | last_name | date_of_birth
  -- ------------+-----------+---------------
  --  Pat        | Morgan    | NULL
COMMIT;
```

### Writes — INSTEAD OF trigger

Prisma's `update` against the view must route to the base table. An `INSTEAD OF` trigger does that, validating each changed column against `column_role_access`:

```sql
CREATE OR REPLACE FUNCTION case_data_v_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.first_name IS DISTINCT FROM OLD.first_name
     AND NOT role_can_column('case_data', 'first_name', 'U') THEN
    RAISE EXCEPTION 'no write permission on case_data.first_name';
  END IF;
  IF NEW.last_name IS DISTINCT FROM OLD.last_name
     AND NOT role_can_column('case_data', 'last_name', 'U') THEN
    RAISE EXCEPTION 'no write permission on case_data.last_name';
  END IF;
  IF NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
     AND NOT role_can_column('case_data', 'date_of_birth', 'U') THEN
    RAISE EXCEPTION 'no write permission on case_data.date_of_birth';
  END IF;

  UPDATE case_data
  SET first_name    = NEW.first_name,
      last_name     = NEW.last_name,
      date_of_birth = NEW.date_of_birth
  WHERE id = OLD.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER case_data_v_iou
INSTEAD OF UPDATE ON case_data_v
FOR EACH ROW EXECUTE FUNCTION case_data_v_update();
```

The base table's row-level UPDATE policy still gates which rows the trigger can touch; the trigger adds the per-column check.

### Prisma model points at the view

```prisma
model Case {
  id          String    @id @db.Uuid
  reference   String
  state       String
  revision    BigInt
  createdAt   DateTime  @map("created_at")

  firstName   String?   @map("first_name")
  lastName    String?   @map("last_name")
  dateOfBirth DateTime? @map("date_of_birth") @db.Date

  supportingStatements SupportingStatement[]

  @@map("case_data_v")
}
```

Two important Prisma details:

- **Column-protected fields are nullable in TS** even if the base column is `NOT NULL`. The view returns `NULL` on mask; the type must reflect that. The application can't statically distinguish "value is genuinely NULL" from "masked".
- The model points at the view (`case_data_v`), not the table. Writes work because of the `INSTEAD OF` trigger; reads benefit from the masking.

### Nullable in TypeScript, NOT NULL at rest — handled by the generator

`first_name` is `NOT NULL` in `case_data`. The masking view returns `NULL` for it whenever the caller's roles don't include read access. The view-side Prisma model has to type it as `String?` to be honest about both cases.

The generator (see [Generating the boilerplate](#generating-the-boilerplate)) does this automatically: every field that carries an `@access` annotation is emitted as nullable in the view-mapped model, regardless of whether the base column is `NOT NULL`. The developer never hand-writes the two-model split.

Per-field rule:

| Base column | Has `@access`? | Generated view-model field |
|---|---|---|
| `NOT NULL` | yes | `T?` (forced nullable — could be masked) |
| `NOT NULL` | no | `T` (no masking, stays `NOT NULL`) |
| nullable | either | `T?` (unchanged) |

### Working with the nullable fields

Two patterns; pick whichever fits the call site.

**1. Lean into the nullability (default).** The TypeScript type tells the truth about the access boundary. Most UIs already render fields conditionally, so the null-check costs nothing:

```ts
const c = await db.caseView.findUnique({ where: { id } });
if (c?.dateOfBirth) renderDob(c.dateOfBirth);
```

**2. Assert visibility once for trusted regions.** A tiny runtime helper for code that has already established it's running with the right roles:

```ts
// libs/postgres-prisma/src/visible.ts
export function visible<T>(value: T | null | undefined, field: string): T {
  if (value == null) {
    throw new Error(`${field} not visible to current role context`);
  }
  return value;
}
```

```ts
const c = await db.caseView.findUnique({ where: { id } });
const dob = visible(c?.dateOfBirth, "dateOfBirth");   // narrowed to Date
```

The narrowed type is non-nullable; the runtime check guards against a misconfigured role list. Use it in caseworker handlers that have already authenticated the role context, not in generic UI code where the null case is meaningful.

### Two models, one source

Because the generator emits the view model from the same annotations that drive the SQL, every annotated table gets two accessors on the Prisma client:

- **`prisma.caseView`** — mapped to `case_data_v`. `@access` columns are nullable. Used by request handlers via `withCase()`. The INSTEAD OF trigger handles column-level write enforcement, so writes go through this model too.
- **`prisma.case`** — mapped to `case_data`. All columns reflect their actual DB nullability. Used only from trusted bypass paths (`withBypass()` or as `app_admin`). The main reason it exists: `create()` calls need a model whose required columns line up with the base table's NOT NULL constraints — otherwise you can ship a `create` that omits a required field and only find out when the INSERT fails at runtime.

A lint rule keeps `prisma.case` (the base-table accessor) out of request handlers — only files that establish `withBypass()` or run under a privileged role may use it.

### Prisma usage

Reads — handle nulls:

```ts
const result = await withCase(req.user, caseId, roles, (db) =>
  db.case.findUnique({
    where: { id: caseId },
    include: { supportingStatements: true }
  })
);
// For a [CONTRIBUTOR]: result.dateOfBirth is null. The frontend hides the field.
```

Writes — translate trigger errors to HTTP:

```ts
export const PATCH = async (req: Request, res: Response) => {
  try {
    const roles = await resolveRolesForCase(req.user, req.params.caseId);
    await withCase(req.user, req.params.caseId, roles, (db) =>
      db.case.update({
        where: { id: req.params.caseId },
        data: { dateOfBirth: req.body.dateOfBirth }
      })
    );
    res.status(204).end();
  } catch (err) {
    if ((err as Error).message.includes("no write permission")) {
      return res.status(403).json({ error: (err as Error).message });
    }
    throw err;
  }
};
```

A `[CONTRIBUTOR]` calling this PATCH gets a 403 — the trigger raises, Prisma surfaces it as a `PrismaClientKnownRequestError`, the handler translates.

## Putting it all together — request flow

```
┌─────────────────────────────────────────────────────────────────┐
│  HTTP request: PATCH /cases/:caseId                              │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│  authenticate(req)                  → user                       │
│  resolveRolesForCase(user, caseId)  → roles: string[]            │
│                                                                  │
│  withCase(user, caseId, roles, async (db) => {                   │
│    // prisma.$transaction opens BEGIN                            │
│    set_config('app.user_id',    user.id,         true)           │
│    set_config('app.case_id',    caseId,          true)           │
│    set_config('app.user_roles', roles.join(','), true)           │
│                                                                  │
│    await db.case.update(...)        ┐                            │
│      ↓                              │                            │
│      INSTEAD OF trigger validates   │ all of this                │
│      ↓                              │ inside a single            │
│      UPDATE case_data ...           │ transaction                │
│      ↓                              │                            │
│      RLS case_data_update gates     │                            │
│      ↓                              │                            │
│      audit_case_data trigger fires  │                            │
│      ↓                              │                            │
│      INSERT INTO case_event ...     │                            │
│      ↓                              │                            │
│      UPDATE case_data.revision ...  ┘                            │
│  })                                                              │
│  // COMMIT (or ROLLBACK on any failure — atomic)                │
└─────────────────────────────────────────────────────────────────┘
```

A failure anywhere — policy violation, trigger exception, network blip — rolls back the case-data write *and* the audit row *and* the revision bump.

## ORM-agnostic application layer

The contract every ORM has to satisfy:

1. Acquire a connection.
2. `BEGIN`.
3. `SELECT set_config('app.user_id', $1, true); SELECT set_config('app.case_id', $2, true); SELECT set_config('app.user_roles', $3, true);`
4. Run the actual queries.
5. `COMMIT`.

Prisma 7:

```ts
// libs/postgres-prisma/src/case-scope.ts
import { prisma } from "./index.js";
import type { Prisma } from "@prisma/client";

export type ScopedClient = Prisma.TransactionClient;

interface User { id: string; }

export async function withCase<T>(
  user: User,
  caseId: string,
  roles: string[],
  fn: (db: ScopedClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id',    ${user.id},        true)`;
    await tx.$executeRaw`SELECT set_config('app.case_id',    ${caseId},         true)`;
    await tx.$executeRaw`SELECT set_config('app.user_roles', ${roles.join(",")}, true)`;
    return fn(tx);
  });
}

export async function withBypass<T>(fn: (db: ScopedClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'true', true)`;
    return fn(tx);
  });
}
```

Drizzle would be `db.transaction(async tx => { await tx.execute(sql\`select set_config(…)\`); ... })`. Raw `pg`: `client.query('BEGIN')` / `client.query('SELECT set_config(...)')`. The security model is unchanged.

### Optional request middleware

```ts
// apps/api/src/middleware/case-scope.ts
import type { Request, Response, NextFunction } from "express";
import { withCase, type ScopedClient } from "@hmcts/postgres-prisma/case-scope";
import { resolveRolesForCase } from "./role-resolver.js";

declare module "express-serve-static-core" {
  interface Request { db?: ScopedClient }
}

export function caseScope() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const caseId = req.params.caseId;
    if (!req.user || !caseId) return next();
    const roles = await resolveRolesForCase(req.user, caseId);
    await withCase(req.user, caseId, roles, async (db) => {
      req.db = db;
      await new Promise<void>((resolve, reject) => {
        res.on("finish", () => resolve());
        res.on("error", reject);
        next();
      });
    });
  };
}
```

`resolveRolesForCase` is service-specific — it consults whatever the source of truth is (local table, AM, session). The DB never sees it.

## Bypass for admin and cron

Two mechanisms:

1. **`BYPASSRLS` Postgres role** — migrations, scheduled jobs that connect as `app_admin`. No session-var dance. Used for the abandoned-draft sweeper, schema migrations, ES indexer.
2. **`SELECT set_config('app.bypass_rls', 'true', true)`** — admin Node tools that share the `app_user` pool but need temporary escalation. Always transaction-scoped via `is_local := true`.

Keep an allow-list of call sites and a code review checklist.

## Operational notes

- **No user identity in policies.** Policies reference `app.case_id`, `app.user_roles`, and `app.bypass_rls`. `app.user_id` is read only by the audit trigger. The DB layer is identity-free.
- **PgBouncer mode**: transaction-pooling (HMCTS default) works because the whole `BEGIN…COMMIT` runs on one backend connection. Statement-pooling would not work — `set_config(...)` would be lost between statements.
- **Pool sizing**: one transaction per HTTP request means pool size must reflect concurrent request count. Reasonable for citizen-frontend traffic; measure for high-RPS internal APIs.
- **Role-resolution cost**: every request makes one extra lookup before opening the transaction. If the source is a local table, index it on `(user_id, case_id)` and the cost is sub-ms. If it's a network call to AM, cache per (user, case) within the request.
- **Performance of the role check**: `role = ANY(app_roles())` is an array-membership test in PG. Fast for small arrays (single digits — typical). Helper functions are `STABLE` so the planner caches results within a query.
- **Schema authoring**: this is a lot of SQL. It's all mechanical and should be generated from annotations on the Prisma schema (`/// @scope case role-tagged`, `/// @column-access ROLE:R,U`) by extending the existing CCD-definition generator in `libs/prisma-ccd-definition/`. The same annotation drives the CCD JSON output, the RLS policies, the audit trigger, and the masking view.
- **Distinguishing "masked" from "actually NULL"**: usually unnecessary. If a UI needs it, expose a sibling view returning booleans (`first_name_visible`, `date_of_birth_visible`).
- **Snapshot granularity**: the audit trigger captures one row at a time (`to_jsonb(NEW)`). A whole-case snapshot would need to assemble joined state — expensive. Start with per-row; aggregate later if reporting demands it.

## Verification checklist

A spike to validate this approach should answer at least these:

1. **Forged `case_id` is denied.** Set `app.case_id = caseB`, `app.user_roles = '<your real roles for caseA>'`; querying `case_data` returns zero rows.
2. **Party-tagged child filtering works.** With `app.party_ids = '<party1>'`, see only party 1's statement; with `'<party2>'`, only party 2's; with both ids, both rows.
2a. **Role without a party row sees no party rows.** With `user_roles = 'CITIZEN,[SPONSOR]'` but `app.party_ids = ''`, `supporting_statement` returns zero rows (deny by default).
2b. **Party without a role never reaches gate 3.** A `case_party` row with no `[SPONSOR]` RAS grant fails the page guard (`requireRole`) — the transaction never opens, so the party ids are never set.
3. **Column masking works.** A request with `user_roles = 'SPONSOR'` reads `date_of_birth` as NULL.
4. **Column write rejection works.** Same request updating `date_of_birth` gets a trigger exception.
5. **Audit row produced on every write.** Insert, update, delete; the three corresponding `case_event` rows exist with correct ops, JSONB snapshots, the user's roles in `actor_roles`, and their party ids in `actor_parties`.
6. **Atomicity.** Force the audit insert to fail; the underlying write rolls back.
7. **Missing session vars deny everything.** Open a transaction as `app_user`; skip the `set_config` calls; every `SELECT` returns zero rows.
8. **Bypass for migrations.** Connect as `app_admin`; cross-case query without any session vars; succeeds.
9. **ORM swap.** Rewrite one route in raw `pg` against the same database; policies and audit triggers fire identically.
10. **Per-request overhead acceptable.** Benchmark a hot-path read with and without the wrapper. Expect <2 ms added (role resolution + transaction setup).

## Generating the boilerplate

Writing the policies, audit-trigger attachments, masking view, and INSTEAD OF trigger by hand for every table is mechanical and error-prone. Drive it from the Prisma schema via a **custom Prisma generator** — registered in `schema.prisma`, invoked automatically by `prisma generate` (and therefore by `prisma migrate dev`).

### Annotations

Declared as triple-slash comments on the model and its fields. Same data that documents the schema also drives the SQL.

| Annotation | Where | Meaning |
|---|---|---|
| `/// @case-scoped` | model | Emit row-level RLS policies + audit trigger. Default scope column is `case_id`. |
| `/// @case-scoped via=id` | model | Same, but the case id IS the row's primary key. Used on the root `case_data` model. |
| `/// @row-role` | field | This column's value tags the row's *capacity*. Adds `<column> = ANY(app_roles())` to every policy on this model. At most one per model. |
| `/// @row-party` | field | This column's value tags the row's *party*. Adds `<column> = ANY(app_parties())` to every policy on this model. At most one per model; mutually exclusive with `@row-role`. |
| `/// @access ROLE:CRU,ROLE2:R` | field | Per-role CRUD on this column. Drives the masking view, the INSTEAD OF trigger, and the `column_role_access` seed. |

Worked example:

```prisma
/// @case-scoped via=id
model Case {
  id        String   @id @default(uuid()) @db.Uuid
  reference String   @unique
  state     String
  revision  BigInt   @default(0)

  /// @access CREATOR:CRU,SPONSOR:R
  firstName   String   @map("first_name")
  /// @access CREATOR:CRU,SPONSOR:R
  lastName    String   @map("last_name")
  /// @access CREATOR:CRU
  dateOfBirth DateTime @map("date_of_birth") @db.Date

  supportingStatements SupportingStatement[]
  @@map("case_data")
}

/// @case-scoped
model SupportingStatement {
  id      String @id @default(uuid()) @db.Uuid
  caseId  String @map("case_id") @db.Uuid
  /// @row-party
  partyId String @map("party_id") @db.Uuid
  content String
  case    Case   @relation(fields: [caseId], references: [id], onDelete: Cascade)
  @@map("supporting_statement")
}
```

`@access` grants are keyed by *capacity* (`CREATOR`, `SPONSOR`), emitted unbracketed into the `column_role_access` seed. There is no `SPONSOR_1`/`SPONSOR_2` split — column grants were always by capacity.

### What each annotation generates

Concrete input → output, using the schema above.

**`@case-scoped` (and `@case-scoped via=id`)** — emit RLS policies and attach the audit trigger:

```sql
ALTER TABLE case_data ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS case_data_read ON case_data;
CREATE POLICY case_data_read ON case_data FOR SELECT
USING (app_bypass() OR id = app_case());
-- ... insert/update/delete policies in the same shape

DROP TRIGGER IF EXISTS audit_case_data ON case_data;
CREATE TRIGGER audit_case_data AFTER INSERT OR UPDATE OR DELETE ON case_data
FOR EACH ROW EXECUTE FUNCTION audit_case_scoped_table();
```

**`@row-party`** on a field — adds the party-match clause to every policy on that model:

```sql
CREATE POLICY supporting_statement_read ON supporting_statement FOR SELECT
USING (app_bypass() OR (case_id = app_case() AND party_id = ANY(app_parties())));
```

(`@row-role` is identical but appends `role = ANY(app_roles())` instead — use it for capacity-tagged rows.)

**`@access ROLE:CRU,…`** on fields — drives four outputs in parallel: the masking view, the INSTEAD OF trigger, the `column_role_access` seed, and a sibling Prisma view model with the field rewritten as nullable.

The view model is emitted to a separate file under `prisma/schema/_generated/` (gitignored, regenerated on every `prisma generate`). For the `Case` example above the generator writes:

```prisma
// prisma/schema/_generated/case.view.prisma — DO NOT EDIT
model CaseView {
  id        String   @id @db.Uuid
  reference String
  state     String
  revision  BigInt
  createdAt DateTime @map("created_at")

  firstName   String?   @map("first_name")           // NOT NULL in base; @access → nullable here
  lastName    String?   @map("last_name")            // NOT NULL in base; @access → nullable here
  dateOfBirth DateTime? @map("date_of_birth") @db.Date // NOT NULL in base; @access → nullable here

  supportingStatements SupportingStatementView[]    // relations rewritten to point at view models

  @@map("case_data_v")
}
```

The hand-authored `Case` model (mapped to `case_data`, with `NOT NULL` types) stays unchanged. Prisma's multi-file schema mode merges both into one client: `prisma.case` for trusted base-table access, `prisma.caseView` for the masking view. See [Two models, one source](#two-models-one-source).

For the seed, the same `@access` declarations also produce:

```sql
DELETE FROM column_role_access WHERE table_name='case_data';
INSERT INTO column_role_access VALUES
  ('case_data','first_name','CREATOR','R'),  ('case_data','first_name','CREATOR','U'),
  ('case_data','first_name','SPONSOR','R'),
  ('case_data','last_name','CREATOR','R'),   ('case_data','last_name','CREATOR','U'),
  ('case_data','last_name','SPONSOR','R'),
  ('case_data','date_of_birth','CREATOR','R'), ('case_data','date_of_birth','CREATOR','U');
```

Column grants are keyed by *capacity*, emitted unbracketed — `SPONSOR` gets read-only on the names, no numbered split.

`C` letters in the CRUD string only contribute to the table-level `table_role_access` seed (no per-row row to attach to yet); `R` and `U` letters both contribute to `column_role_access` and to the masking view / trigger. `D` letters are recorded on `table_role_access` if you want row-level delete to honour column-level grants.

Same `@access` declarations drive the matching `CASE WHEN` branches in the view and `IF NEW.x IS DISTINCT FROM …` checks in the INSTEAD OF trigger — one annotation, three coordinated outputs.

### Registering the generator

Add a second `generator` block alongside `client`:

```prisma
// schema.prisma
generator client {
  provider = "prisma-client-js"
}

generator dbAccess {
  provider = "@hmcts/prisma-db-access-generator"
  output   = "../prisma/db-access.sql"
}
```

Prisma now invokes our generator as part of every `prisma generate`. The SQL file is rewritten in place whenever the schema or annotations change.

### Generator shape

About 50 lines, using Prisma's official helper. Each `emit*` function is a pure `(model) => string` — easy to snapshot-test against a fixture schema.

```ts
// packages/prisma-db-access-generator/src/index.ts
#!/usr/bin/env node
import { generatorHandler, type DMMF } from "@prisma/generator-helper";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

generatorHandler({
  onManifest: () => ({
    version: "0.1.0",
    defaultOutput: "../prisma/db-access.sql",
    prettyName: "DB Access SQL",
  }),
  onGenerate: async (options) => {
    const out = options.generator.output!.value!;
    const sql = emitSql(options.dmmf.datamodel.models);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, sql, "utf-8");
  },
});

function emitSql(models: DMMF.Model[]): string {
  return models
    .map(model => {
      const scope = parseAnnotation(model.documentation, "@case-scoped");
      if (!scope) return "";
      return [
        emitPolicies(model, scope),
        emitAuditTrigger(model),
        ...(hasAccessAnnotations(model)
          ? [emitView(model), emitInsteadOfTrigger(model), emitColumnSeed(model)]
          : []),
      ].join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}
```

### Generated SQL is idempotent

Every statement uses `DROP IF EXISTS … CREATE`, `CREATE OR REPLACE`, or `DELETE … INSERT` (for the column-access seed). Re-applying is safe; partial state from a half-applied migration won't deadlock the next run.

### Applying it as part of migrate

Prisma's generators run *after* `prisma migrate dev` has applied the schema migration, so the RLS SQL isn't part of the same transaction as the `CREATE TABLE`s. Apply it as a follow-up:

```json
// package.json
{
  "scripts": {
    "db:migrate:dev":    "prisma migrate dev    && psql $DATABASE_URL -f prisma/db-access.sql",
    "db:migrate:deploy": "prisma migrate deploy && psql $DATABASE_URL -f prisma/db-access.sql"
  }
}
```

One `yarn db:migrate:dev` invocation to the engineer; two phases internally. Production deploys do the same — the idempotent `DROP/CREATE` means re-running the SQL on every deploy is fine.

### What this gives you

- **One source of truth.** Annotations on the Prisma schema drive both client types and DB policies. No drift.
- **CI hygiene.** `prisma generate` writes a deterministic file; CI fails if `prisma/db-access.sql` is out of date with `schema.prisma`. Missing commits get caught before merge.
- **Reusable across services.** The generator is a separate npm package. Other services adopt the model by adding the four-line generator block to their schema.

### When you'd outgrow this

The generator-plus-`psql` shape is pragmatic and matches Prisma's intended extension points. If you ever need the schema diff and the RLS SQL to commit in the same DB transaction — for example, because you can't tolerate a one-second window where new tables exist without policies — you'd skip generators and build a small `db:migrate` CLI on top of `@prisma/internals` that interleaves both into one migration file. That's more code and reinvents Prisma's migrate command for marginal gain in most services.

