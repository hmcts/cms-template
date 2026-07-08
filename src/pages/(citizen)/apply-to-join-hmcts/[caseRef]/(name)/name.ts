import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";

const en = {
  title: "What is your name?",
  firstNameLabel: "First name",
  lastNameLabel: "Last name",
  errors: {
    firstNameRequired: "Enter your first name",
    firstNameTooLong: "First name must be 100 characters or fewer",
    lastNameRequired: "Enter your last name",
    lastNameTooLong: "Last name must be 100 characters or fewer"
  }
};

const cy = {
  title: "Beth yw eich enw?",
  firstNameLabel: "Enw cyntaf",
  lastNameLabel: "Cyfenw",
  errors: {
    firstNameRequired: "Rhowch eich enw cyntaf",
    firstNameTooLong: "Rhaid i'r enw cyntaf fod yn 100 nod neu lai",
    lastNameRequired: "Rhowch eich cyfenw",
    lastNameTooLong: "Rhaid i'r cyfenw fod yn 100 nod neu lai"
  }
};

const BACK = "start";
const NEXT = "date-of-birth";

const schema = (t: typeof en.errors) =>
  z.object({
    firstName: z.string().trim().min(1, t.firstNameRequired).max(100, t.firstNameTooLong),
    lastName: z.string().trim().min(1, t.lastNameRequired).max(100, t.lastNameTooLong)
  });

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.db.applicant.findFirst({ select: { firstName: true, lastName: true } });
  render(req, res, { firstName: applicant?.firstName ?? "", lastName: applicant?.lastName ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const parsed = schema(t).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, fieldErrors(parsed.error));
  }
  await req.db.applicant.update({ where: { caseId: req.caseId }, data: parsed.data });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("name", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message]));
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
