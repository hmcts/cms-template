import type { Response } from "express";
import {
  type ApplicantWithAddress,
  ApplicationSyncError,
  isApplicationComplete,
  loadApplicant,
  loadApplication,
  resolveSponsorNames,
  submitApplication
} from "#case";
import { requireRole } from "#oidc";
import { type Application, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./check-answers.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application] = await Promise.all([loadApplicant(req.db), loadApplication(req.db)]);
  if (!applicant || !application) {
    return res.status(404).end();
  }
  await render(req, res, applicant, application);
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application] = await Promise.all([loadApplicant(req.db), loadApplication(req.db)]);
  if (!applicant || !application) {
    return res.status(404).end();
  }

  if (!isApplicationComplete(applicant, application)) {
    return await render(req, res, applicant, application);
  }

  try {
    await submitApplication(req.user, req.db, req.caseId);
  } catch (err) {
    // Local is the system of record: on a CCD-sync failure the submission
    // still stands (case is AWAITING_SPONSOR), so proceed to confirmation and
    // log for reconciliation. Anything else is a real fault → propagate.
    if (err instanceof ApplicationSyncError) {
      console.error(`CCD sync failed for case ${req.params.caseRef}:`, err.cause);
    } else {
      throw err;
    }
  }

  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/confirmation`);
};

async function render(req: RequestWithCaseState, res: Response, applicant: ApplicantWithAddress, application: Application): Promise<void> {
  const sponsorNames = await resolveSponsorNames([application.sponsor1UserId, application.sponsor2UserId]);
  res.render("check-answers", {
    en,
    cy,
    applicant,
    application,
    sponsor1Name: sponsorNames[application.sponsor1UserId ?? ""],
    sponsor2Name: sponsorNames[application.sponsor2UserId ?? ""],
    complete: isApplicationComplete(applicant, application),
    base: `/apply-to-join-hmcts/${req.params.caseRef}`
  });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
