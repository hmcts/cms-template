import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { fieldErrors } from "#zod-validation";
import { cy, en } from "./name.i18n.js";

const BACK = "start";
const NEXT = "date-of-birth";
const MAX_NAME_LENGTH = 100;

// Messages are content keys resolved against the page content at render time.
const schema = z.object({
  firstName: z.string().trim().min(1, "firstNameRequired").max(MAX_NAME_LENGTH, "firstNameTooLong"),
  lastName: z.string().trim().min(1, "lastNameRequired").max(MAX_NAME_LENGTH, "lastNameTooLong")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.dbTx((db) => db.applicant.findFirst({ select: { firstName: true, lastName: true } }));
  render(req, res, { firstName: applicant?.firstName ?? "", lastName: applicant?.lastName ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, fieldErrors(parsed.error));
  }
  await req.dbTx((db) => db.applicant.update({ where: { caseId: req.caseId }, data: parsed.data }));
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("name", { en, cy, maxLength: MAX_NAME_LENGTH, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
