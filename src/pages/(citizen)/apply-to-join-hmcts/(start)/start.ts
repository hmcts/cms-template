import type { Request, Response } from "express";
import { createDraft } from "../../../../libs/developer-application/service.js";
import { requireRole } from "../../../../middleware/require-role.js";
import type { CmsSession } from "../../../../middleware/session-user.js";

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

const getHandler = async (_req: Request, res: Response) => {
  res.render("citizen-start", { en, cy });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const draft = (session.developerApplication ??= {});
  if (!draft.applicationId) {
    const { id, caseRef } = await createDraft(session.user?.sub);
    draft.applicationId = id;
    draft.caseRef = caseRef ?? undefined;
  }
  res.redirect("/apply-to-join-hmcts/personal-details");
};

const guards = [requireRole("citizen")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
