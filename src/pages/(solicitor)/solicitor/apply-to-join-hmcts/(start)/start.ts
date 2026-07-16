import type { Response } from "express";
import { createSolicitorDraftCase } from "#case";
import { refreshCaseRoles } from "#ccd-client";
import { type AuthenticatedRequest, requireRole } from "#oidc";
import { cy, en } from "./start.i18n.js";

// Local entry point into the solicitor journey. The real entry is XUI's
// *Create case* button (the case-create inbound dispatcher), but the XUI
// handoff mechanism is a project non-goal ("just assume it can be done"), so
// this manual start route makes the journey reachable in local dev. Both share
// one create code path (createSolicitorDraftCase). See docs/ticket-9.
const getHandler = (_req: AuthenticatedRequest, res: Response) => {
  res.render("solicitor-start", { en, cy });
};

const postHandler = async (req: AuthenticatedRequest, res: Response) => {
  const { caseRef, ccdId } = await createSolicitorDraftCase(req.user);
  await refreshCaseRoles(req, ccdId);
  res.redirect(302, `/solicitor/apply-to-join-hmcts/${caseRef}/details`);
};

export const GET = [requireRole("solicitor"), getHandler];
export const POST = [requireRole("solicitor"), postHandler];
