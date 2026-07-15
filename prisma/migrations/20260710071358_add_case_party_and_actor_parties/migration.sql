-- AlterTable
ALTER TABLE "case_event" ADD COLUMN     "actor_parties" UUID[];

-- CreateTable
CREATE TABLE "case_party" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "case_party_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_party_user_id_idx" ON "case_party"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "case_party_case_id_role_rank_key" ON "case_party"("case_id", "role", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "case_party_case_id_role_user_id_key" ON "case_party"("case_id", "role", "user_id");

-- AddForeignKey
ALTER TABLE "case_party" ADD CONSTRAINT "case_party_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Helper + audit function for the new party mechanism. These also live in
-- prisma/bootstrap.sql (first-run), but the production migrate path
-- (`prisma migrate deploy && psql db-access.sql`) never re-runs bootstrap, so
-- an UPGRADED environment needs them created here — the generated db-access.sql
-- now references app_parties() and the audit trigger records actor_parties.
-- CREATE OR REPLACE keeps this consistent with bootstrap and safe on a fresh DB.
CREATE OR REPLACE FUNCTION app_parties() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(NULLIF(current_setting('app.party_ids', true), ''), ',')::uuid[],
    ARRAY[]::uuid[]
  )
$$;

CREATE OR REPLACE FUNCTION audit_case_scoped_table() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_case_id  uuid;
  v_row_id   uuid;
  v_before   jsonb;
  v_after    jsonb;
  v_revision bigint;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  v_before := CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_after  := CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_case_id := coalesce((v_after->>'case_id')::uuid, (v_before->>'case_id')::uuid);
  v_row_id  := coalesce((v_after->>'id')::uuid, (v_before->>'id')::uuid);

  IF v_case_id IS NULL AND TG_TABLE_NAME = 'case_data' THEN
    v_case_id := v_row_id;
  END IF;

  IF TG_TABLE_NAME = 'case_data' THEN
    v_revision := coalesce((v_after->>'revision')::bigint, (v_before->>'revision')::bigint, 0);
  ELSE
    UPDATE case_data SET revision = revision + 1
    WHERE id = v_case_id
    RETURNING revision INTO v_revision;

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
