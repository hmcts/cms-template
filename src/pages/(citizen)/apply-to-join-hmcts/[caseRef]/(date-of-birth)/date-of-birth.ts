import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./date-of-birth.i18n.js";

const BACK = "name";
const NEXT = "home-address";
const MIN_AGE = 16;

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.db.applicant.findFirst({ select: { dateOfBirth: true } });
  const dob = applicant?.dateOfBirth;
  const values = dob ? { "dob-day": String(dob.getUTCDate()), "dob-month": String(dob.getUTCMonth() + 1), "dob-year": String(dob.getUTCFullYear()) } : {};
  render(req, res, values, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const result = parseDob(req.body);
  if ("error" in result) {
    return render(req, res, req.body, { "dob-day": result.error });
  }
  await req.db.applicant.update({ where: { caseId: req.caseId }, data: { dateOfBirth: result.date } });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

// Returns a content key on failure; translateErrors resolves it at render time.
function parseDob(body: Record<string, unknown>): { date: Date } | { error: string } {
  const day = String(body["dob-day"] ?? "").trim();
  const month = String(body["dob-month"] ?? "").trim();
  const year = String(body["dob-year"] ?? "").trim();
  if (!day && !month && !year) {
    return { error: "required" };
  }

  const parts = z
    .object({ day: z.coerce.number().int().min(1).max(31), month: z.coerce.number().int().min(1).max(12), year: z.coerce.number().int().min(1900).max(9999) })
    .safeParse({ day, month, year });
  if (!parts.success) {
    return { error: "invalid" };
  }

  const { day: d, month: m, year: y } = parts.data;
  const date = new Date(Date.UTC(y, m - 1, d));
  // Reject overflow (e.g. 31 Feb rolls to March).
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return { error: "invalid" };
  }

  const now = new Date();
  if (date.getTime() >= now.getTime()) {
    return { error: "future" };
  }

  const sixteenthBirthday = new Date(Date.UTC(y + MIN_AGE, m - 1, d));
  if (sixteenthBirthday.getTime() > now.getTime()) {
    return { error: "tooYoung" };
  }

  return { date };
}

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("date-of-birth", { en, cy, values, errors, minAge: MIN_AGE, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
