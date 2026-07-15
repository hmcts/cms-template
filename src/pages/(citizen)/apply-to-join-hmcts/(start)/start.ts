import type { Response } from "express";
import { createDraftCase, findCaseForCitizen } from "#case";
import { type AuthenticatedRequest, requireRole } from "#oidc";
import { CaseState } from "#prisma-client";
import { cy, en } from "./start.i18n.js";

const getHandler = async (req: AuthenticatedRequest, res: Response) => {
  const own = await findCaseForCitizen(req.user.uid);
  // Already applied (submitted/approved/rejected) → their journey is done; send
  // them to the dashboard rather than offering a second application. A DRAFT is
  // resumable (shown on this page); no case → a fresh start.
  if (own && own.state !== CaseState.DRAFT) {
    return res.redirect(302, "/apply-to-join-hmcts");
  }
  res.render("start", { en, cy, draftRef: own ? own.reference : undefined });
};

const postHandler = async (req: AuthenticatedRequest, res: Response) => {
  const own = await findCaseForCitizen(req.user.uid);
  // Already submitted → never create a second case; bounce to the dashboard.
  if (own && own.state !== CaseState.DRAFT) {
    return res.redirect(302, "/apply-to-join-hmcts");
  }
  // A draft already exists (double-submit / refresh) → resume it, don't re-create.
  if (own) {
    return res.redirect(302, `/apply-to-join-hmcts/${own.reference}/check-answers`);
  }

  const { caseRef } = await createDraftCase(req, req.user);

  res.redirect(302, `/apply-to-join-hmcts/${caseRef}/name`);
};

export const GET = [requireRole("citizen"), getHandler];
export const POST = [requireRole("citizen"), postHandler];
