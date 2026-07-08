import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./previous-employment-dates.i18n.js";

const BACK = "previous-employment";
const NEXT = "experience";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.db.application.findFirst({
    select: { previouslyWorkedAtHmcts: true, previousEmploymentFrom: true, previousEmploymentTo: true }
  });
  // Only reachable from the Yes branch — direct access after No skips here.
  if (application?.previouslyWorkedAtHmcts !== true) {
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
  }
  render(req, res, { ...monthYear("from", application.previousEmploymentFrom), ...monthYear("to", application.previousEmploymentTo) }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const from = parseMonthYear(req.body, "from", t.fromRequired, t.fromInvalid);
  const to = parseMonthYear(req.body, "to", t.toRequired, t.toInvalid);
  const errors: Record<string, string> = {};
  if ("error" in from) {
    errors["from-month"] = from.error;
  }
  if ("error" in to) {
    errors["to-month"] = to.error;
  }

  if (!("error" in from) && !("error" in to)) {
    const now = Date.now();
    if (from.date.getTime() >= now || to.date.getTime() >= now) {
      errors["from-month"] = t.future;
    } else if (from.date.getTime() > to.date.getTime()) {
      errors["to-month"] = t.order;
    }
  }

  if (Object.keys(errors).length > 0) {
    return render(req, res, req.body, errors);
  }
  await req.db.application.update({
    where: { caseId: req.caseId },
    data: { previousEmploymentFrom: (from as { date: Date }).date, previousEmploymentTo: (to as { date: Date }).date }
  });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function parseMonthYear(body: Record<string, unknown>, prefix: string, requiredMsg: string, invalidMsg: string): { date: Date } | { error: string } {
  const month = String(body[`${prefix}-month`] ?? "").trim();
  const year = String(body[`${prefix}-year`] ?? "").trim();
  if (!month && !year) {
    return { error: requiredMsg };
  }
  const parsed = z.object({ month: z.coerce.number().int().min(1).max(12), year: z.coerce.number().int().min(1900).max(9999) }).safeParse({ month, year });
  if (!parsed.success) {
    return { error: invalidMsg };
  }
  return { date: new Date(Date.UTC(parsed.data.year, parsed.data.month - 1, 1)) };
}

function monthYear(prefix: string, date: Date | null | undefined): Record<string, string> {
  if (!date) {
    return {};
  }
  return { [`${prefix}-month`]: String(date.getUTCMonth() + 1), [`${prefix}-year`]: String(date.getUTCFullYear()) };
}

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("previous-employment-dates", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
