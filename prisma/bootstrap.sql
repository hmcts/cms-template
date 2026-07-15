-- Database bootstrap. Run once per environment, before `prisma migrate`.
-- Idempotent: safe to re-apply.
--
-- Creates the two Postgres roles, the session-variable helpers, the audit
-- function, and grants the default privileges new tables will inherit.
--
-- The runtime app pool connects as the superuser (`hmcts` in docker /
-- managed-identity in prod) and opts into RLS per-transaction via
-- `SET LOCAL ROLE app_user` inside `withCase()`. `app_admin` is reserved
-- for migrations and operator tooling.

-- ----- Roles -----

DO $$ BEGIN
  CREATE ROLE app_user NOBYPASSRLS LOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE ROLE app_admin BYPASSRLS LOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

GRANT USAGE ON SCHEMA public TO app_user, app_admin;

-- Tables created later (by `prisma migrate`) inherit these grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- ----- Session-variable helpers -----
--
-- Set once per transaction by `withCase()`:
--   SELECT set_config('app.case_id',    '<uuid>',            true);
--   SELECT set_config('app.user_roles', 'CITIZEN,[SPONSOR]', true);
--   SELECT set_config('app.party_ids',  '<uuid>,<uuid>',     true);  -- case_party ids
--   SELECT set_config('app.user_id',    '<uuid>',            true);  -- audit only
--   SELECT set_config('app.bypass_rls', 'true',              true);  -- withBypass only
--
-- `app.user_roles` carries capacity (RAS case roles + user type); `app.party_ids`
-- carries the caller's `case_party` row ids on this case, resolved by the service
-- (never RAS). See docs/ACCESS_CONTROL.md gate 2 and docs/CASE_FIELD_ACCESS.md.

CREATE OR REPLACE FUNCTION app_case() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.case_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app_roles() RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(NULLIF(current_setting('app.user_roles', true), ''), ','),
    ARRAY[]::text[]
  )
$$;

-- The caller's `case_party` row ids on `app.case_id`. Consumed by @row-party
-- policies (`<col> = ANY(app_parties())`). Empty/unset reads as deny-all, so a
-- [SPONSOR] capacity grant with no party row matches no party-tagged rows.
CREATE OR REPLACE FUNCTION app_parties() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(NULLIF(current_setting('app.party_ids', true), ''), ',')::uuid[],
    ARRAY[]::uuid[]
  )
$$;

CREATE OR REPLACE FUNCTION app_bypass() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true) = 'true', false)
$$;

-- Audit only — never referenced by an RLS policy.
CREATE OR REPLACE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

-- Used by the masking view and INSTEAD OF trigger (emitted by the generator).
-- `column_role_access` is created by `prisma migrate` — this function
-- resolves the table at call time, so it is safe to define before the table
-- exists.
CREATE OR REPLACE FUNCTION role_can_column(
  p_table text, p_column text, p_crud char(1)
) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_ok boolean;
BEGIN
  IF app_bypass() THEN RETURN true; END IF;
  SELECT EXISTS (
    SELECT 1
    FROM column_role_access cra
    WHERE cra.table_name  = p_table
      AND cra.column_name = p_column
      AND cra.crud        = p_crud
      AND cra.role        = ANY(app_roles())
  ) INTO v_ok;
  RETURN v_ok;
END;
$$;

-- ----- Audit trigger -----
--
-- One row per successful write to a case-scoped table. Attached to every
-- @case-scoped model by the generator (except `case_event` itself).

CREATE OR REPLACE FUNCTION audit_case_scoped_table() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_case_id  uuid;
  v_row_id   uuid;
  v_before   jsonb;
  v_after    jsonb;
  v_revision bigint;
BEGIN
  -- Skip nested invocations. When this trigger UPDATEs case_data.revision
  -- it fires itself; depth>1 means we're already inside an audit pass.
  IF pg_trigger_depth() > 1 THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  v_before := CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_after  := CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_case_id := coalesce((v_after->>'case_id')::uuid, (v_before->>'case_id')::uuid);
  v_row_id  := coalesce((v_after->>'id')::uuid, (v_before->>'id')::uuid);

  -- The root case table uses `id` as the scope column rather than `case_id`.
  IF v_case_id IS NULL AND TG_TABLE_NAME = 'case_data' THEN
    v_case_id := v_row_id;
  END IF;

  IF TG_TABLE_NAME = 'case_data' THEN
    -- Don't bump the root row's revision from inside its own audit (the
    -- pg_trigger_depth guard above also blocks the recursive UPDATE).
    -- Read the revision off the row itself instead.
    v_revision := coalesce((v_after->>'revision')::bigint, (v_before->>'revision')::bigint, 0);
  ELSE
    UPDATE case_data SET revision = revision + 1
    WHERE id = v_case_id
    RETURNING revision INTO v_revision;

    -- If the case is already gone (cascade DELETE) we have nothing to audit.
    IF v_revision IS NULL THEN
      RETURN coalesce(NEW, OLD);
    END IF;
  END IF;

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
    TG_TABLE_NAME, left(TG_OP, 1)::"AuditOp",
    v_row_id, v_before, v_after
  );
  RETURN coalesce(NEW, OLD);
END;
$$;
