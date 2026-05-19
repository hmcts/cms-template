import type { Request, Response } from "express";
import { updateDraft } from "../../../../libs/developer-application/service.js";
import { personalDetailsSchema, zodErrorsToFieldErrors } from "../../../../libs/developer-application/validation.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

const en = {
  title: "Your personal details",
  applicantNameLabel: "Full name",
  applicantEmailLabel: "Email address",
  githubUsernameLabel: "GitHub username",
  githubUsernameHint: "The handle you use on github.com (no @ prefix).",
  locationLabel: "Where would you be based?",
  locationHint: "The town or city you'd work from."
};

const cy = {
  title: "Eich manylion personol",
  applicantNameLabel: "Enw llawn",
  applicantEmailLabel: "Cyfeiriad e-bost",
  githubUsernameLabel: "Enw defnyddiwr GitHub",
  githubUsernameHint: "Yr enw rydych chi'n ei ddefnyddio ar github.com (heb @).",
  locationLabel: "Ble fyddech chi'n gweithio?",
  locationHint: "Y dref neu'r ddinas y byddech chi'n gweithio ohoni."
};

const getHandler = async (req: Request, res: Response) => {
  const draft = ((req.session as CmsSession).developerApplication ??= {});
  res.render("citizen-personal-details", { en, cy, data: draft });
};

const postHandler = async (req: Request, res: Response) => {
  const result = personalDetailsSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("citizen-personal-details", { en, cy, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  const draft = ((req.session as CmsSession).developerApplication ??= {});
  Object.assign(draft, result.data);

  if (draft.applicationId) {
    await updateDraft(draft.applicationId, result.data);
  }

  res.redirect("/apply-to-join-hmcts/experience");
};

const guards = [requireRole("citizen")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
