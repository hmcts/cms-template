import type { Request, Response } from "express";
import { updateDraft } from "../../../../libs/developer-application/service.js";
import { personalDetailsSchema, zodErrorsToFieldErrors } from "../../../../libs/developer-application/validation.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

const en = {
  title: "Candidate personal details",
  applicantNameLabel: "Candidate's full name",
  applicantEmailLabel: "Candidate's email address",
  githubUsernameLabel: "Candidate's GitHub username",
  githubUsernameHint: "Their handle on github.com (no @ prefix).",
  locationLabel: "Where would the candidate be based?"
};

const cy = {
  title: "Manylion personol yr ymgeisydd",
  applicantNameLabel: "Enw llawn yr ymgeisydd",
  applicantEmailLabel: "Cyfeiriad e-bost yr ymgeisydd",
  githubUsernameLabel: "Enw defnyddiwr GitHub yr ymgeisydd",
  githubUsernameHint: "Eu henw ar github.com (heb @).",
  locationLabel: "Ble fyddai'r ymgeisydd wedi'i leoli?"
};

const getHandler = async (req: Request, res: Response) => {
  const draft = ((req.session as CmsSession).developerApplication ??= {});
  res.render("solicitor-personal-details", { en, cy, data: draft });
};

const postHandler = async (req: Request, res: Response) => {
  const result = personalDetailsSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("solicitor-personal-details", { en, cy, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  const draft = ((req.session as CmsSession).developerApplication ??= {});
  Object.assign(draft, result.data);

  if (draft.applicationId) {
    await updateDraft(draft.applicationId, result.data);
  }

  res.redirect("/solicitor/apply-to-join-hmcts/experience");
};

const guards = [requireRole("solicitor")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
