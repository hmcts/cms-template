-- The generated masking view application_v (from the prior db-access.sql)
-- SELECTs these columns, so the DROP is blocked until the view is gone. Drop it
-- here; the db-access.sql applied right after `migrate deploy` recreates it
-- without the sponsor columns. (Fresh DBs: the view may not exist yet — IF EXISTS.)
DROP VIEW IF EXISTS "application_v";

-- AlterTable
ALTER TABLE "application" DROP COLUMN "sponsor1_user_id",
DROP COLUMN "sponsor2_user_id";
