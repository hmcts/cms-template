import type { Request, Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, requireCaseState, scopedDb } from "#prisma-client";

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

const handler = async (req: Request, res: Response) => {
  const { db } = scopedDb(req);
  const application = await db.application.findFirst({ select: { previouslyWorkedAtHmcts: true } });
  const current = application?.previouslyWorkedAtHmcts;
  render(req, res, { previouslyWorked: current === true ? "yes" : current === false ? "no" : "" }, {});
};

const submit = async (req: Request, res: Response) => {
  const { db, caseId } = scopedDb(req);
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const parsed = schema(t).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { previouslyWorked: t.required });
  }

  if (parsed.data.previouslyWorked === "yes") {
    await db.application.update({ where: { caseId }, data: { previouslyWorkedAtHmcts: true } });
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/previous-employment-dates`);
  }
  // Answering No clears any dates entered on a previous Yes — the
  // "changing your answer clears data" rule (see docs/ticket-6).
  await db.application.update({ where: { caseId }, data: { previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null } });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/experience`);
};

function render(req: Request, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("previous-employment", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), handler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), submit];
