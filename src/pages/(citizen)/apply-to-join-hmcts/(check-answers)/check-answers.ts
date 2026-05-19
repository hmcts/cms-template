import type { Request, Response } from "express";
import { submit } from "../../../../libs/developer-application/service.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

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

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  res.render("citizen-check-answers", { en, cy, data: draft });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  if (!draft.applicationId) {
    return res.redirect("/apply-to-join-hmcts");
  }
  await submit(draft.applicationId);
  const caseRef = draft.caseRef ?? "no-case-ref-yet";
  session.developerApplication = undefined;
  res.redirect(`/apply-to-join-hmcts/confirmation?ref=${encodeURIComponent(caseRef)}`);
};

const guards = [requireRole("citizen")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
