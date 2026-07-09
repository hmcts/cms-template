import type { Response } from "express";
import { createDraftCase, findDraftCaseForCitizen } from "#case";
import { type AuthenticatedRequest, requireRole } from "#oidc";
import { cy, en } from "./start.i18n.js";

const getHandler = async (req: AuthenticatedRequest, res: Response) => {
  const draftRef = await findDraftCaseForCitizen(req.user.uid);
  res.render("start", { en, cy, draftRef });
};

const postHandler = async (req: AuthenticatedRequest, res: Response) => {
  // Refresh (don't create twice) if a draft already exists — guards
  // against a double-submit / browser refresh of the start form.
  const existing = await findDraftCaseForCitizen(req.user.uid);
  if (existing) {
    return res.redirect(302, `/apply-to-join-hmcts/${existing}/check-answers`);
  }

  const { caseRef } = await createDraftCase(req, req.user);

  res.redirect(302, `/apply-to-join-hmcts/${caseRef}/name`);
};

export const GET = [requireRole("citizen"), getHandler];
export const POST = [requireRole("citizen"), postHandler];
