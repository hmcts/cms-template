-- AlterTable
ALTER TABLE "applicant" ADD COLUMN     "user_id" TEXT;

-- AlterTable
ALTER TABLE "application" ADD COLUMN     "sponsor1_user_id" TEXT,
ADD COLUMN     "sponsor2_user_id" TEXT;
