import type { Request, Response } from "express";
import { updateDraft } from "../../../../services/developer-application-service.js";
import { experienceSchema, zodErrorsToFieldErrors } from "../../../../services/developer-application-validation.js";
import { type CmsSession, getApplicationDraft } from "../../../../services/session.js";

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

export const GET = async (req: Request, res: Response) => {
  const draft = getApplicationDraft(req.session as CmsSession);
  res.render("solicitor-experience", { en, cy, data: draft });
};

export const POST = async (req: Request, res: Response) => {
  const result = experienceSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("solicitor-experience", { en, cy, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  const draft = getApplicationDraft(req.session as CmsSession);
  Object.assign(draft, result.data);

  if (draft.applicationId) {
    await updateDraft(draft.applicationId, result.data);
  }

  res.redirect("/solicitor/apply-to-join-hmcts/check-answers");
};
