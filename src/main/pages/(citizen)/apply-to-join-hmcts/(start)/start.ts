import type { Request, Response } from "express";
import { createDraft } from "../../../../services/developer-application-service.js";
import { type CmsSession, getApplicationDraft } from "../../../../services/session.js";

const en = {
  title: "Apply to join HMCTS as a developer",
  intro: "This service lets you apply to become a developer at HMCTS. You'll need:",
  bullets: [
    "your name and email",
    "your GitHub username",
    "an idea of your experience and the languages you've used",
    "a short paragraph explaining why you want to join"
  ],
  start: "Start now"
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS fel datblygwr",
  intro: "Mae'r gwasanaeth hwn yn caniatáu i chi wneud cais i ddod yn ddatblygwr yn HMCTS. Bydd angen:",
  bullets: [
    "eich enw a'ch e-bost",
    "eich enw defnyddiwr GitHub",
    "syniad o'ch profiad a'r ieithoedd rydych chi wedi'u defnyddio",
    "paragraff byr yn esbonio pam yr hoffech ymuno"
  ],
  start: "Dechrau nawr"
};

export const GET = async (_req: Request, res: Response) => {
  res.render("citizen-start", { en, cy });
};

export const POST = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = getApplicationDraft(session);
  if (!draft.applicationId) {
    const { id, caseRef } = await createDraft(session.user?.id);
    draft.applicationId = id;
    draft.caseRef = caseRef ?? undefined;
  }
  res.redirect("/apply-to-join-hmcts/personal-details");
};
