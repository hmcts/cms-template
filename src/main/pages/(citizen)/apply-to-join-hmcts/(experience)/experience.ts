import type { Request, Response } from "express";
import { updateDraft } from "../../../../services/developer-application-service.js";
import { experienceSchema, zodErrorsToFieldErrors } from "../../../../services/developer-application-validation.js";
import { type CmsSession, getApplicationDraft } from "../../../../services/session.js";

const en = {
  title: "Your experience",
  yearsExperienceLabel: "Years of professional experience",
  primaryLanguageLabel: "Primary programming language",
  primaryLanguageOptions: ["Java", "TypeScript", "Python", "Go", "C#", "Other"],
  frameworksLabel: "Frameworks you've shipped with",
  frameworksHint: "Select all that apply.",
  frameworksOptions: ["Spring Boot", "Express", "React", "Angular", "Django", ".NET"],
  motivationLabel: "Why do you want to join HMCTS?",
  motivationHint: "20 to 500 characters."
};

const cy = {
  title: "Eich profiad",
  yearsExperienceLabel: "Blynyddoedd o brofiad proffesiynol",
  primaryLanguageLabel: "Prif iaith raglennu",
  primaryLanguageOptions: ["Java", "TypeScript", "Python", "Go", "C#", "Arall"],
  frameworksLabel: "Fframweithiau rydych wedi cyflwyno gyda nhw",
  frameworksHint: "Dewiswch bopeth sy'n berthnasol.",
  frameworksOptions: ["Spring Boot", "Express", "React", "Angular", "Django", ".NET"],
  motivationLabel: "Pam ydych chi am ymuno â HMCTS?",
  motivationHint: "Rhwng 20 a 500 nod."
};

export const GET = async (req: Request, res: Response) => {
  const draft = getApplicationDraft(req.session as CmsSession);
  res.render("citizen-experience", { en, cy, data: draft });
};

export const POST = async (req: Request, res: Response) => {
  const result = experienceSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("citizen-experience", { en, cy, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  const draft = getApplicationDraft(req.session as CmsSession);
  Object.assign(draft, result.data);

  if (draft.applicationId) {
    await updateDraft(draft.applicationId, result.data);
  }

  res.redirect("/apply-to-join-hmcts/check-answers");
};
