import type { Request, Response } from "express";
import { createDraft } from "../../../../libs/developer-application/service.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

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

const getHandler = async (_req: Request, res: Response) => {
  res.render("solicitor-start", { en, cy });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  if (!draft.applicationId) {
    const { id, caseRef } = await createDraft(session.user?.sub);
    draft.applicationId = id;
    draft.caseRef = caseRef ?? undefined;
  }
  res.redirect("/solicitor/apply-to-join-hmcts/personal-details");
};

const guards = [requireRole("solicitor")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
