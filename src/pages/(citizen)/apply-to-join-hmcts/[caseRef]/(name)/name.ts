import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./name.i18n.js";

const BACK = "start";
const NEXT = "date-of-birth";
const MAX_NAME_LENGTH = 100;

const schema = (errors: ReturnType<typeof en>["errors"]) =>
  z.object({
    firstName: z.string().trim().min(1, errors.firstNameRequired).max(MAX_NAME_LENGTH, errors.firstNameTooLong),
    lastName: z.string().trim().min(1, errors.lastNameRequired).max(MAX_NAME_LENGTH, errors.lastNameTooLong)
  });

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.db.applicant.findFirst({ select: { firstName: true, lastName: true } });
  render(req, res, { firstName: applicant?.firstName ?? "", lastName: applicant?.lastName ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const content = res.locals.locale === "cy" ? cy : en;
  const { errors } = content({ maxLength: MAX_NAME_LENGTH });

  const parsed = schema(errors).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, fieldErrors(parsed.error));
  }
  await req.db.applicant.update({ where: { caseId: req.caseId }, data: parsed.data });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("name", { en, cy, maxLength: MAX_NAME_LENGTH, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), issue.message]));
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
