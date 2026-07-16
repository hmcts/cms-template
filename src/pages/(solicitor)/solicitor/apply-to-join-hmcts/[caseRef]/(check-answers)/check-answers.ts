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

interface SolicitorDetails {
  firmName: string | null;
  sraNumber: string | null;
}

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const { applicant, application, sponsors, solicitorDetails } = await load(req);
  if (!applicant || !application) {
    return res.status(404).end();
  }
  await render(req, res, applicant, application, sponsors, solicitorDetails);
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const { applicant, application, sponsors, solicitorDetails } = await load(req);
  if (!applicant || !application) {
    return res.status(404).end();
  }
  if (!isApplicationComplete(applicant, application, sponsors.length)) {
    return render(req, res, applicant, application, sponsors, solicitorDetails);
  }

  try {
    // The same submit path as the citizen journey: commit locally (local is the
    // system of record), then mirror to CCD. A CCD-sync failure still proceeds
    // to confirmation; anything else propagates. See docs/ticket-9.
    const submission = await req.dbTx((db) => commitApplicationSubmission(db, req.caseId));
    await syncApplicationToCcd(req.user, submission);
  } catch (err) {
    if (!(err instanceof ApplicationSyncError)) {
      throw err;
    }
    console.error(`CCD sync failed for case ${req.params.caseRef}:`, err.cause);
  }

  res.redirect(302, `/solicitor/apply-to-join-hmcts/${req.params.caseRef}/confirmation`);
};

function load(req: RequestWithCaseState): Promise<{
  applicant: ApplicantWithAddress | null;
  application: Application | null;
  sponsors: { userId: string; rank: number }[];
  solicitorDetails: SolicitorDetails | null;
}> {
  return req.dbTx(async (db) => ({
    applicant: await loadApplicant(db),
    application: await loadApplication(db),
    sponsors: await loadSponsorParties(db),
    // The firm details are the solicitor journey's extra fields; the shared
    // loadApplication() doesn't include the relation, so read it here.
    solicitorDetails: (await db.solicitorDetails.findFirst({ select: { firmName: true, sraNumber: true } })) as SolicitorDetails | null
  }));
}

async function render(
  req: RequestWithCaseState,
  res: Response,
  applicant: ApplicantWithAddress,
  application: Application,
  sponsors: { userId: string; rank: number }[],
  solicitorDetails: SolicitorDetails | null
): Promise<void> {
  const sponsor1UserId = sponsorByRank(sponsors, 1);
  const sponsor2UserId = sponsorByRank(sponsors, 2);
  const sponsorNames = await resolveSponsorNames([sponsor1UserId, sponsor2UserId]);
  res.render("solicitor-check-answers", {
    en,
    cy,
    applicant,
    application,
    solicitorDetails,
    sponsor1Name: sponsorNames[sponsor1UserId ?? ""],
    sponsor2Name: sponsorNames[sponsor2UserId ?? ""],
    complete: isApplicationComplete(applicant, application, sponsors.length),
    base: `/solicitor/apply-to-join-hmcts/${req.params.caseRef}`
  });
}

export const GET = [requireRole("solicitor"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("solicitor"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
