import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./experience.i18n.js";

const BACK = "previous-employment";
const NEXT = "sponsors";
const MAX = 2000;

const schema = (t: typeof en.errors) =>
  z.object({
    experience: z.string().trim().min(1, t.required).min(10, t.tooShort).max(MAX, t.tooLong)
  });

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.db.application.findFirst({ select: { experience: true } });
  render(req, res, { experience: application?.experience ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const parsed = schema(t).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { experience: parsed.error.issues[0]?.message ?? t.required });
  }
  await req.db.application.update({ where: { caseId: req.caseId }, data: { experience: parsed.data.experience } });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("experience", { en, cy, values, errors, maxlength: MAX, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
