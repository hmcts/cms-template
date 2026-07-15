import type { Response } from "express";
import {
  type ApplicantWithAddress,
  ApplicationSyncError,
  commitApplicationSubmission,
  isApplicationComplete,
  loadApplicant,
  loadApplication,
  loadSponsorParties,
  resolveSponsorNames,
  sponsorByRank,
  syncApplicationToCcd
} from "#case";
import { requireRole } from "#oidc";
import { type Application, CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./check-answers.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application, sponsors] = await req.dbTx((db) => Promise.all([loadApplicant(db), loadApplication(db), loadSponsorParties(db)]));
  if (!applicant || !application) {
    return res.status(404).end();
  }
  await render(req, res, applicant, application, sponsors);
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const [applicant, application, sponsors] = await req.dbTx((db) => Promise.all([loadApplicant(db), loadApplication(db), loadSponsorParties(db)]));
  if (!applicant || !application) {
    return res.status(404).end();
  }
  if (!isApplicationComplete(applicant, application, sponsors.length)) {
    return render(req, res, applicant, application, sponsors);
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

async function render(
  req: RequestWithCaseState,
  res: Response,
  applicant: ApplicantWithAddress,
  application: Application,
  sponsors: { userId: string; rank: number }[]
): Promise<void> {
  const sponsor1UserId = sponsorByRank(sponsors, 1);
  const sponsor2UserId = sponsorByRank(sponsors, 2);
  const sponsorNames = await resolveSponsorNames([sponsor1UserId, sponsor2UserId]);
  res.render("check-answers", {
    en,
    cy,
    applicant,
    application,
    sponsor1Name: sponsorNames[sponsor1UserId ?? ""],
    sponsor2Name: sponsorNames[sponsor2UserId ?? ""],
    complete: isApplicationComplete(applicant, application, sponsors.length),
    base: `/apply-to-join-hmcts/${req.params.caseRef}`
  });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
