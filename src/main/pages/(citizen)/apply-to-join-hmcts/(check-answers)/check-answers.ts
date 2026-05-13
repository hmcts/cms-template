import type { Request, Response } from "express";
import { submit } from "../../../../services/developer-application-service.js";
import { type CmsSession, clearApplicationDraft, getApplicationDraft } from "../../../../services/session.js";

const en = {
  title: "Check your answers",
  changeLink: "Change",
  submitButton: "Submit application",
  noDraft: "We couldn't find an in-progress application. Start again."
};

const cy = {
  title: "Gwirio'ch atebion",
  changeLink: "Newid",
  submitButton: "Cyflwyno'r cais",
  noDraft: "Ni allem ddod o hyd i gais ar y gweill. Dechreuwch eto."
};

export const GET = async (req: Request, res: Response) => {
  const draft = getApplicationDraft(req.session as CmsSession);
  res.render("citizen-check-answers", { en, cy, data: draft });
};

export const POST = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = getApplicationDraft(session);
  if (!draft.applicationId) {
    return res.redirect("/apply-to-join-hmcts");
  }
  await submit(draft.applicationId);
  const caseRef = draft.caseRef ?? "no-case-ref-yet";
  clearApplicationDraft(session);
  res.redirect(`/apply-to-join-hmcts/confirmation?ref=${encodeURIComponent(caseRef)}`);
};
