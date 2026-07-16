import type { Response } from "express";
import { createSolicitorDraftCase } from "#case";
import { refreshCaseRoles } from "#ccd-client";
import { type AuthenticatedRequest, requireRole } from "#oidc";
import { cy, en } from "./index.i18n.js";

// XUI's *Create case* button deep-links a professional here to start a new
// case (the `:base/cases/case-create/:jurisdiction/:caseType/:eventId` inbound
// URL deferred from ticket 3). Only solicitors create via XUI in this service;
// caseworkers review, they don't author applications. `expected_sub` on the
// inbound URL is handled globally by validateExpectedSub. See ticket-9 spec.
const getHandler = async (req: AuthenticatedRequest, res: Response) => {
  const eventId = String(req.params.eventId);

  // `ext:createCase` is the CMS create event (see ccd-definition/CaseEvent.json).
  // The ext: prefix is what makes XUI's Create Case flow decentralise to here.
  if (eventId === "ext:createCase") {
    const { caseRef, ccdId } = await createSolicitorDraftCase(req.user);
    await refreshCaseRoles(req, ccdId);
    return res.redirect(302, `/solicitor/apply-to-join-hmcts/${caseRef}/details`);
  }
  return res.status(404).render("_errors/unknown-event", { en, cy, eventId });
};

export const GET = [requireRole("solicitor"), getHandler];
