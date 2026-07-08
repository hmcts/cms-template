import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";

const en = {
  title: "Have you previously worked at HMCTS?",
  yes: "Yes",
  no: "No",
  errors: { required: "Select whether you have previously worked at HMCTS" }
};

const cy = {
  title: "Ydych chi wedi gweithio yn HMCTS o'r blaen?",
  yes: "Ydw",
  no: "Nac ydw",
  errors: { required: "Dewiswch a ydych wedi gweithio yn HMCTS o'r blaen" }
};

const BACK = "home-address";

const schema = (t: typeof en.errors) => z.object({ previouslyWorked: z.enum(["yes", "no"], { message: t.required }) });

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const application = await req.db.application.findFirst({ select: { previouslyWorkedAtHmcts: true } });
  const current = application?.previouslyWorkedAtHmcts;
  render(req, res, { previouslyWorked: current === true ? "yes" : current === false ? "no" : "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const parsed = schema(t).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { previouslyWorked: t.required });
  }

  if (parsed.data.previouslyWorked === "yes") {
    await req.db.application.update({ where: { caseId: req.caseId }, data: { previouslyWorkedAtHmcts: true } });
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/previous-employment-dates`);
  }
  // Answering No clears any dates entered on a previous Yes — the
  // "changing your answer clears data" rule (see docs/ticket-6).
  await req.db.application.update({
    where: { caseId: req.caseId },
    data: { previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null }
  });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/experience`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("previous-employment", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
