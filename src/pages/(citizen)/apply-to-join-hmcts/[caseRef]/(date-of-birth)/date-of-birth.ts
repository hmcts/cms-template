import type { Response } from "express";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { parseDayMonthYear } from "#zod-validation";
import { cy, en } from "./date-of-birth.i18n.js";

const BACK = "name";
const NEXT = "home-address";
const MIN_AGE = 16;

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.dbTx((db) => db.applicant.findFirst({ select: { dateOfBirth: true } }));
  const dob = applicant?.dateOfBirth;
  const values = dob ? { "dob-day": String(dob.getUTCDate()), "dob-month": String(dob.getUTCMonth() + 1), "dob-year": String(dob.getUTCFullYear()) } : {};
  render(req, res, values, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const dob = parseDob(req.body);
  if (dob.error) {
    return render(req, res, req.body, { "dob-day": dob.error });
  }
  await req.dbTx((db) => db.applicant.update({ where: { caseId: req.caseId }, data: { dateOfBirth: dob.date } }));
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

// Parse the 3-part input, then apply the applicant's own rules (in the past,
// at least MIN_AGE). Returns a content key on failure — resolved at render time.
function parseDob(body: Record<string, unknown>): { date?: Date; error?: string } {
  const parsed = parseDayMonthYear(body, "dob", { required: "required", invalid: "invalid" });
  if (!parsed.date) {
    return parsed;
  }

  const now = new Date();
  if (parsed.date.getTime() >= now.getTime()) {
    return { error: "future" };
  }

  const sixteenthBirthday = new Date(Date.UTC(parsed.date.getUTCFullYear() + MIN_AGE, parsed.date.getUTCMonth(), parsed.date.getUTCDate()));
  if (sixteenthBirthday.getTime() > now.getTime()) {
    return { error: "tooYoung" };
  }

  return { date: parsed.date };
}

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("date-of-birth", { en, cy, values, errors, minAge: MIN_AGE, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
