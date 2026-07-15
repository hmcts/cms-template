import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./previous-employment.i18n.js";

const BACK = "home-address";

// The message is a content key resolved against the page content at render time.
const schema = z.object({
  previouslyWorked: z.enum(["yes", "no"], { message: "required" })
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.dbTx((db) => db.application.findFirst({ select: { previouslyWorkedAtHmcts: true } }));
  const current = application?.previouslyWorkedAtHmcts;
  render(req, res, { previouslyWorked: current === true ? "yes" : current === false ? "no" : "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { previouslyWorked: "required" });
  }

  if (parsed.data.previouslyWorked === "yes") {
    await req.dbTx((db) => db.application.update({ where: { caseId: req.caseId }, data: { previouslyWorkedAtHmcts: true } }));
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/previous-employment-dates`);
  }
  // Answering No clears any dates entered on a previous Yes — the
  // "changing your answer clears data" rule.
  await req.dbTx((db) =>
    db.application.update({
      where: { caseId: req.caseId },
      data: { previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null }
    })
  );
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/experience`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("previous-employment", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
