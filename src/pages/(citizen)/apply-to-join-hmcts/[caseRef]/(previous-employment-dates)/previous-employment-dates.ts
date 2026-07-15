import type { Response } from "express";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { parseMonthYear } from "#zod-validation";
import { cy, en } from "./previous-employment-dates.i18n.js";

const BACK = "previous-employment";
const NEXT = "experience";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.dbTx((db) =>
    db.application.findFirst({
      select: { previouslyWorkedAtHmcts: true, previousEmploymentFrom: true, previousEmploymentTo: true }
    })
  );
  // Only reachable from the Yes branch — direct access after No skips here.
  if (application?.previouslyWorkedAtHmcts !== true) {
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
  }
  render(req, res, { ...monthYear("from", application.previousEmploymentFrom), ...monthYear("to", application.previousEmploymentTo) }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const from = parseMonthYear(req.body, "from", { required: "fromRequired", invalid: "fromInvalid" });
  const to = parseMonthYear(req.body, "to", { required: "toRequired", invalid: "toInvalid" });

  // Field-level: surface any parse errors first.
  const errors: Record<string, string> = {};
  if (from.error) {
    errors["from-month"] = from.error;
  }
  if (to.error) {
    errors["to-month"] = to.error;
  }

  // Cross-field: only meaningful once both dates parsed.
  if (from.date && to.date) {
    if (from.date.getTime() >= Date.now() || to.date.getTime() >= Date.now()) {
      errors["from-month"] = "future";
    } else if (from.date > to.date) {
      errors["to-month"] = "order";
    }
  }

  if (Object.keys(errors).length > 0 || !from.date || !to.date) {
    return render(req, res, req.body, errors);
  }
  await req.dbTx((db) =>
    db.application.update({
      where: { caseId: req.caseId },
      data: { previousEmploymentFrom: from.date, previousEmploymentTo: to.date }
    })
  );
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function monthYear(prefix: string, date: Date | null | undefined): Record<string, string> {
  if (!date) {
    return {};
  }
  return { [`${prefix}-month`]: String(date.getUTCMonth() + 1), [`${prefix}-year`]: String(date.getUTCFullYear()) };
}

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("previous-employment-dates", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
