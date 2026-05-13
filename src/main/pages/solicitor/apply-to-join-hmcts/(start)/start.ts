import type { Request, Response } from "express";
import { createDraft } from "../../../../services/developer-application-service.js";
import { type CmsSession, getApplicationDraft } from "../../../../services/session.js";

const en = {
  title: "Apply on behalf of a candidate",
  intro: "Use this flow to submit an application on a candidate's behalf. You'll be able to track its status from your case list.",
  start: "Start application"
};

const cy = {
  title: "Cyflwyno cais ar ran ymgeisydd",
  intro: "Defnyddiwch y llif hwn i gyflwyno cais ar ran ymgeisydd. Byddwch yn gallu tracio ei statws o'ch rhestr achosion.",
  start: "Dechrau cais"
};

export const GET = async (_req: Request, res: Response) => {
  res.render("solicitor-start", { en, cy });
};

export const POST = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = getApplicationDraft(session);
  if (!draft.applicationId) {
    const { id, caseRef } = await createDraft(session.user?.id);
    draft.applicationId = id;
    draft.caseRef = caseRef ?? undefined;
  }
  res.redirect("/solicitor/apply-to-join-hmcts/personal-details");
};
