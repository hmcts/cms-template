import type { Response } from "express";
import { loadApplicant, loadApplication } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./review.i18n.js";

const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

/**
 * Sponsor review page. Reads the applicant + application through `req.dbTx`,
 * scoped as the sponsor — gate 3 masks everything [SPONSOR_1|2] may not see
 * (date of birth, email, address) to NULL, so the handler renders only the
 * applicant name + experience it gets back. It deliberately does NOT filter
 * fields in TS: the redaction is the database's job (docs/CASE_FIELD_ACCESS.md).
 */
const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application] = await req.dbTx((db) => Promise.all([loadApplicant(db), loadApplication(db)]));
  res.render("review", {
    en,
    cy,
    applicantName: `${applicant?.firstName ?? ""} ${applicant?.lastName ?? ""}`.trim(),
    experience: application?.experience ?? "",
    nextHref: `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`,
    backHref: "/apply-to-join-hmcts"
  });
};

export const GET = [prismaClient(), requireRole("citizen", SPONSOR_ROLES), requireCaseState("AWAITING_SPONSOR"), getHandler];
