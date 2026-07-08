import type { Request, Response } from "express";
import { createDraftCase, findDraftCaseForCitizen } from "#case";
import { requireRole } from "#oidc";
import { cy, en } from "./start.i18n.js";

const getHandler = async (req: Request, res: Response) => {
  const draftRef = await findDraftCaseForCitizen(req.user?.uid);
  res.render("start", { en, cy, draftRef });
};

const postHandler = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) {
    return res.redirect(302, "/login");
  }

  // Refresh (don't create twice) if a draft already exists — guards
  // against a double-submit / browser refresh of the start form.
  const existing = await findDraftCaseForCitizen(user.uid);
  if (existing) {
    return res.redirect(302, `/apply-to-join-hmcts/${existing}/check-answers`);
  }

  const { caseRef } = await createDraftCase(req, user);

  res.redirect(302, `/apply-to-join-hmcts/${caseRef}/name`);
};

export const GET = [requireRole("citizen"), getHandler];
export const POST = [requireRole("citizen"), postHandler];
