-- CreateEnum
CREATE TYPE "CaseState" AS ENUM ('DRAFT', 'AWAITING_SPONSOR', 'AWAITING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReviewOutcome" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AuditOp" AS ENUM ('I', 'U', 'D');

-- CreateTable
CREATE TABLE "case_event" (
    "id" BIGSERIAL NOT NULL,
    "case_id" UUID NOT NULL,
    "revision" BIGINT NOT NULL,
    "event_id" TEXT NOT NULL,
    "actor" UUID NOT NULL,
    "actor_roles" TEXT[],
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "table_name" TEXT NOT NULL,
    "op" "AuditOp" NOT NULL,
    "row_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "case_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "column_role_access" (
    "table_name" TEXT NOT NULL,
    "column_name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "crud" CHAR(1) NOT NULL,

    CONSTRAINT "column_role_access_pkey" PRIMARY KEY ("table_name","column_name","role","crud")
);

-- CreateTable
CREATE TABLE "case_data" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "state" "CaseState" NOT NULL DEFAULT 'DRAFT',
    "revision" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_data_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "experience" TEXT,
    "previously_worked_at_hmcts" BOOLEAN,
    "previous_employment_from" DATE,
    "previous_employment_to" DATE,
    "date_submitted" TIMESTAMP(3),
    "solicitor_details_id" UUID,

    CONSTRAINT "application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applicant" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "email" TEXT,
    "date_of_birth" DATE,
    "address_id" UUID,

    CONSTRAINT "applicant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "address" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "line1" TEXT,
    "line2" TEXT,
    "town" TEXT,
    "postcode" TEXT,

    CONSTRAINT "address_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitor_details" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "firm_name" TEXT,
    "sra_number" TEXT,
    "solicitor_user_id" TEXT,

    CONSTRAINT "solicitor_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ccd_case_view" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "state" "CaseState" NOT NULL,
    "ccd_ref" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ccd_case_view_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "outcome" "ReviewOutcome" NOT NULL,
    "outcome_reason" TEXT,
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_user_id" UUID NOT NULL,

    CONSTRAINT "review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supporting_statement" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supporting_statement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_event_case_id_revision_idx" ON "case_event"("case_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "case_data_reference_key" ON "case_data"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "application_case_id_key" ON "application"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "application_solicitor_details_id_key" ON "application"("solicitor_details_id");

-- CreateIndex
CREATE UNIQUE INDEX "applicant_case_id_key" ON "applicant"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "applicant_address_id_key" ON "applicant"("address_id");

-- CreateIndex
CREATE INDEX "address_case_id_idx" ON "address"("case_id");

-- CreateIndex
CREATE INDEX "solicitor_details_case_id_idx" ON "solicitor_details"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "ccd_case_view_case_id_key" ON "ccd_case_view"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "ccd_case_view_ccd_ref_key" ON "ccd_case_view"("ccd_ref");

-- CreateIndex
CREATE UNIQUE INDEX "review_case_id_key" ON "review"("case_id");

-- CreateIndex
CREATE INDEX "supporting_statement_case_id_idx" ON "supporting_statement"("case_id");

-- CreateIndex
CREATE INDEX "supporting_statement_case_id_role_idx" ON "supporting_statement"("case_id", "role");

-- AddForeignKey
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application" ADD CONSTRAINT "application_solicitor_details_id_fkey" FOREIGN KEY ("solicitor_details_id") REFERENCES "solicitor_details"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application" ADD CONSTRAINT "application_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applicant" ADD CONSTRAINT "applicant_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "address"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applicant" ADD CONSTRAINT "applicant_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ccd_case_view" ADD CONSTRAINT "ccd_case_view_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supporting_statement" ADD CONSTRAINT "supporting_statement_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "case_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;
