import type { Request, Response } from "express";
import { updateDraft } from "../../../../libs/developer-application/service.js";
import { experienceSchema, zodErrorsToFieldErrors } from "../../../../libs/developer-application/validation.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

const en = {
  title: "Candidate's experience",
  yearsExperienceLabel: "Years of professional experience",
  primaryLanguageLabel: "Primary programming language",
  primaryLanguageOptions: ["Java", "TypeScript", "Python", "Go", "C#", "Other"],
  frameworksLabel: "Frameworks the candidate has shipped with",
  frameworksOptions: ["Spring Boot", "Express", "React", "Angular", "Django", ".NET"],
  motivationLabel: "Why do they want to join HMCTS?"
};

const cy = {
  title: "Profiad yr ymgeisydd",
  yearsExperienceLabel: "Blynyddoedd o brofiad proffesiynol",
  primaryLanguageLabel: "Prif iaith raglennu",
  primaryLanguageOptions: ["Java", "TypeScript", "Python", "Go", "C#", "Arall"],
  frameworksLabel: "Fframweithiau y mae'r ymgeisydd wedi cyflwyno gyda nhw",
  frameworksOptions: ["Spring Boot", "Express", "React", "Angular", "Django", ".NET"],
  motivationLabel: "Pam maen nhw'n awyddus i ymuno â HMCTS?"
};

const getHandler = async (req: Request, res: Response) => {
  const draft = ((req.session as CmsSession).developerApplication ??= {});
  res.render("solicitor-experience", { en, cy, data: draft });
};

const postHandler = async (req: Request, res: Response) => {
  const result = experienceSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("solicitor-experience", { en, cy, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  const draft = ((req.session as CmsSession).developerApplication ??= {});
  Object.assign(draft, result.data);

  if (draft.applicationId) {
    await updateDraft(draft.applicationId, result.data);
  }

  res.redirect("/solicitor/apply-to-join-hmcts/check-answers");
};

const guards = [requireRole("solicitor")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
