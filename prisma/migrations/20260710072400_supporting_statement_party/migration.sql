-- The prior db-access.sql created RLS policies on supporting_statement that
-- reference the `role` column (`role = ANY(app_roles())`), and Postgres records
-- that dependency — so `DROP COLUMN role` is blocked until the policies are
-- dropped. Drop them here; the db-access.sql applied right after `migrate
-- deploy` recreates them party-based (`party_id = ANY(app_parties())`).
-- IF EXISTS keeps this safe on a fresh DB where they were never created.
DROP POLICY IF EXISTS "supporting_statement_read" ON "supporting_statement";
DROP POLICY IF EXISTS "supporting_statement_insert" ON "supporting_statement";
DROP POLICY IF EXISTS "supporting_statement_update" ON "supporting_statement";
DROP POLICY IF EXISTS "supporting_statement_delete" ON "supporting_statement";

-- party_id is NOT NULL with no default and there is no role→party backfill.
-- This is a template with no production data and the reset path is canonical
-- (docs/role-rework § Migration; CLAUDE.md "canonical reset path"), so clear any
-- existing role-tagged statements rather than invent a fabricated mapping.
DELETE FROM "supporting_statement";

-- DropIndex (was case_id+role; the role column is going away)
DROP INDEX IF EXISTS "supporting_statement_case_id_role_idx";

-- AlterTable
ALTER TABLE "supporting_statement" DROP COLUMN "role",
ADD COLUMN     "party_id" UUID NOT NULL,
ADD COLUMN     "submitted_at" TIMESTAMP(3);

-- CreateIndex (unique membership per case; no redundant secondary indexes — F10)
CREATE UNIQUE INDEX "supporting_statement_case_id_party_id_key" ON "supporting_statement"("case_id", "party_id");

-- AddForeignKey
ALTER TABLE "supporting_statement" ADD CONSTRAINT "supporting_statement_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "case_party"("id") ON DELETE CASCADE ON UPDATE CASCADE;
