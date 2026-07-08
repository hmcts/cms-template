import type { Response } from "express";
import { z } from "zod";
import { type ApprovedDeveloper, listApprovedDevelopers } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./sponsors.i18n.js";

const BACK = "experience";
const NEXT = "check-answers";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const application = await req.db.application.findFirst({ select: { sponsor1UserId: true, sponsor2UserId: true } });
  render(req, res, developers, { sponsor1: application?.sponsor1UserId ?? "", sponsor2: application?.sponsor2UserId ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const developers = await listApprovedDevelopers(req.user.uid);
  const allowed = new Set(developers.map((d) => d.userId));

  const parsed = z
    .object({
      sponsor1: z.string().trim().min(1, t.sponsor1Required),
      sponsor2: z.string().trim().min(1, t.sponsor2Required)
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return render(req, res, developers, req.body, fieldErrors(parsed.error));
  }

  const { sponsor1, sponsor2 } = parsed.data;
  const errors: Record<string, string> = {};
  if (!allowed.has(sponsor1)) {
    errors.sponsor1 = t.invalid;
  }
  if (!allowed.has(sponsor2)) {
    errors.sponsor2 = t.invalid;
  }
  if (!errors.sponsor1 && !errors.sponsor2 && sponsor1 === sponsor2) {
    errors.sponsor2 = t.distinct;
  }
  if (Object.keys(errors).length > 0) {
    return render(req, res, developers, req.body, errors);
  }

  await req.db.application.update({ where: { caseId: req.caseId }, data: { sponsor1UserId: sponsor1, sponsor2UserId: sponsor2 } });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(
  req: RequestWithCaseState,
  res: Response,
  developers: ApprovedDeveloper[],
  values: Record<string, unknown>,
  errors: Record<string, string>
): void {
  const options = developers.map((d) => ({ value: d.userId, text: `${d.firstName} ${d.lastName}`.trim() }));
  res.render("sponsors", {
    en,
    cy,
    options,
    hasEnough: developers.length >= 2,
    values,
    errors,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}`
  });
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message]));
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
