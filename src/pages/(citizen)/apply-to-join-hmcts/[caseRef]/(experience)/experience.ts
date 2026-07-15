import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { singleFieldError } from "#zod-validation";
import { cy, en } from "./experience.i18n.js";

const BACK = "previous-employment";
const NEXT = "sponsors";
const MIN = 10;
const MAX = 2000;

const schema = z.object({
  experience: z.string().trim().min(1, "required").min(MIN, "tooShort").max(MAX, "tooLong")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.dbTx((db) => db.application.findFirst({ select: { experience: true } }));
  render(req, res, { experience: application?.experience ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { experience: singleFieldError(parsed.error) });
  }
  await req.dbTx((db) => db.application.update({ where: { caseId: req.caseId }, data: { experience: parsed.data.experience } }));
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("experience", {
    en,
    cy,
    values,
    errors,
    minLength: MIN,
    maxLength: MAX,
    maxlength: MAX,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}`
  });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
