import type { Response } from "express";
import {
  type ApplicantWithAddress,
  ApplicationSyncError,
  commitApplicationSubmission,
  isApplicationComplete,
  loadApplicant,
  loadApplication,
  resolveSponsorNames,
  syncApplicationToCcd
} from "#case";
import { requireRole } from "#oidc";
import { type Application, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./check-answers.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application] = await req.dbTx((db) => Promise.all([loadApplicant(db), loadApplication(db)]));
  if (!applicant || !application) {
    return res.status(404).end();
  }
  await render(req, res, applicant, application);
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application] = await req.dbTx((db) => Promise.all([loadApplicant(db), loadApplication(db)]));
  if (!applicant || !application) {
    return res.status(404).end();
  }
  if (!isApplicationComplete(applicant, application)) {
    return render(req, res, applicant, application);
  }

  try {
    // Commit locally, then mirror to CCD. Local is the system of record, so a
    // CCD-sync failure still proceeds to confirmation; anything else propagates.
    const submission = await req.dbTx((db) => commitApplicationSubmission(db, req.caseId));
    await syncApplicationToCcd(req.user, submission);
  } catch (err) {
    if (!(err instanceof ApplicationSyncError)) {
      throw err;
    }
    console.error(`CCD sync failed for case ${req.params.caseRef}:`, err.cause);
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
