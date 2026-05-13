import type { Request, Response } from "express";
import { submit } from "../../../../services/developer-application-service.js";
import { type CmsSession, clearApplicationDraft, getApplicationDraft } from "../../../../services/session.js";

const en = {
  title: "Check the candidate's answers",
  changeLink: "Change",
  submitButton: "Submit on behalf of candidate"
};

const cy = {
  title: "Gwirio atebion yr ymgeisydd",
  changeLink: "Newid",
  submitButton: "Cyflwyno ar ran yr ymgeisydd"
};

export const GET = async (req: Request, res: Response) => {
  const draft = getApplicationDraft(req.session as CmsSession);
  res.render("solicitor-check-answers", { en, cy, data: draft });
};

export const POST = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = getApplicationDraft(session);
  if (!draft.applicationId) {
    return res.redirect("/solicitor/apply-to-join-hmcts");
  }
  await submit(draft.applicationId);
  clearApplicationDraft(session);
  res.redirect("/solicitor");
};
