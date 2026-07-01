import type { Request, Response } from "express";
import {
  type Applicant,
  type Application,
  ApplicationSyncError,
  isApplicationComplete,
  loadApplicant,
  loadApplication,
  resolveSponsorNames,
  submitApplication
} from "#application";
import { requireRole } from "#oidc";
import { prismaClient, requireCaseState, scopedDb } from "#prisma-client";

const en = {
  title: "Check your answers before submitting your application",
  incompleteTitle: "Your application is not complete",
  incompleteIntro: "Complete the sections marked 'Not provided' before you can submit your application.",
  notProvided: "Not provided",
  yes: "Yes",
  no: "No",
  change: "Change",
  submitHeading: "Submit your application",
  submitIntro: "By submitting this application you confirm that the information you have provided is correct.",
  submit: "Accept and submit",
  rows: {
    name: "Name",
    dateOfBirth: "Date of birth",
    address: "Home address",
    previouslyWorked: "Previously worked at HMCTS",
    employmentDates: "Dates of previous employment",
    experience: "Experience",
    sponsor1: "First sponsor",
    sponsor2: "Second sponsor"
  }
};

const cy = {
  title: "Gwiriwch eich atebion cyn cyflwyno'ch cais",
  incompleteTitle: "Nid yw eich cais yn gyflawn",
  incompleteIntro: "Cwblhewch yr adrannau sydd wedi'u marcio 'Heb ei ddarparu' cyn i chi allu cyflwyno'ch cais.",
  notProvided: "Heb ei ddarparu",
  yes: "Ydw",
  no: "Nac ydw",
  change: "Newid",
  submitHeading: "Cyflwyno'ch cais",
  submitIntro: "Drwy gyflwyno'r cais hwn rydych yn cadarnhau bod yr wybodaeth a roddwyd gennych yn gywir.",
  submit: "Derbyn a chyflwyno",
  rows: {
    name: "Enw",
    dateOfBirth: "Dyddiad geni",
    address: "Cyfeiriad cartref",
    previouslyWorked: "Wedi gweithio yn HMCTS o'r blaen",
    employmentDates: "Dyddiadau cyflogaeth flaenorol",
    experience: "Profiad",
    sponsor1: "Noddwr cyntaf",
    sponsor2: "Ail noddwr"
  }
};

const handler = async (req: Request, res: Response) => {
  const { db } = scopedDb(req);
  const [applicant, application] = await Promise.all([loadApplicant(db), loadApplication(db)]);
  if (!applicant || !application) return res.status(404).end();
  await render(req, res, applicant, application);
};

const submit = async (req: Request, res: Response) => {
  const { db, caseId } = scopedDb(req);
  if (!req.user) return res.status(404).end();

  const [applicant, application] = await Promise.all([loadApplicant(db), loadApplication(db)]);
  if (!applicant || !application) return res.status(404).end();

  // Defence in depth — never submit a case with gaps even if the button was
  // forced. Re-render pointing at the outstanding sections.
  if (!isApplicationComplete(applicant, application)) {
    return await render(req, res, applicant, application);
  }

  try {
    await submitApplication(req.user, db, caseId);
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

async function render(req: Request, res: Response, applicant: Applicant, application: Application): Promise<void> {
  const sponsorNames = await resolveSponsorNames([application.sponsor1UserId, application.sponsor2UserId]);
  res.render("check-answers", {
    en,
    cy,
    applicant,
    application,
    sponsor1Name: application.sponsor1UserId ? sponsorNames[application.sponsor1UserId] : undefined,
    sponsor2Name: application.sponsor2UserId ? sponsorNames[application.sponsor2UserId] : undefined,
    complete: isApplicationComplete(applicant, application),
    base: `/apply-to-join-hmcts/${req.params.caseRef}`
  });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), handler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), submit];
