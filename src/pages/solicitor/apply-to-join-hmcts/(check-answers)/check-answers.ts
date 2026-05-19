import type { Request, Response } from "express";
import { submit } from "../../../../libs/developer-application/service.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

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

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  res.render("solicitor-check-answers", { en, cy, data: draft });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  if (!draft.applicationId) {
    return res.redirect("/solicitor/apply-to-join-hmcts");
  }
  await submit(draft.applicationId);
  session.developerApplication = undefined;
  res.redirect("/solicitor");
};

const guards = [requireRole("solicitor")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
