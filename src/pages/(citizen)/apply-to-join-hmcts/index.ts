import type { Response } from "express";
import { findCaseForCitizen, listSponsoredCases } from "#case";
import { refreshAllCaseRoles } from "#ccd-client";
import { type AuthenticatedRequest, requireRole } from "#oidc";
import { cy, en } from "./index.i18n.js";

// Case roles that mean "you've been asked to sponsor this application".
const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

/**
 * Citizen home. Triages on the citizen's own case:
 *   no case / DRAFT → the start-or-resume page
 *   submitted        → the dashboard (own status + cases they sponsor)
 */
const getHandler = async (req: AuthenticatedRequest, res: Response) => {
  const own = await findCaseForCitizen(req.user.uid);
  if (!own || own.state === "DRAFT") {
    return res.redirect(302, "/apply-to-join-hmcts/start");
  }

  // Refresh the case-role cache once per dashboard view so a sponsor grant
  // made since login shows without re-login (the cache is otherwise only
  // populated at login). A RAS failure falls back to the cached grants
  // rather than 500ing.
  try {
    await refreshAllCaseRoles(req);
  } catch (err) {
    console.error("Failed to refresh case roles for dashboard:", (err as Error).message);
  }

  const caseRoles = req.session.caseRoles ?? {};
  const sponsoredCcdIds = Object.entries(caseRoles)
    .filter(([, roles]) => roles.some((r) => SPONSOR_ROLES.includes(r)))
    .map(([ccdId]) => ccdId);
  const sponsoredCases = await listSponsoredCases(sponsoredCcdIds);

  // Decorate each vouch row with what the *current* sponsor can do: while the
  // case awaits sponsors and they haven't filed their own statement, a live
  // link into the endorsement journey; once they've endorsed (or the case
  // moved on) a link to view their own statement. Which sponsor slot they
  // hold comes from their session grant on that ccd, never the client.
  const sponsoredRows = sponsoredCases.map((c) => {
    const myRole = (caseRoles[c.ccdRef] ?? []).find((r) => SPONSOR_ROLES.includes(r));
    const hasEndorsed = !!myRole && c.endorsedRoles.includes(myRole);
    const canEndorse = c.state === "AWAITING_SPONSOR" && !hasEndorsed;
    return { reference: c.reference, applicantName: c.applicantName, state: c.state, canEndorse, hasEndorsed };
  });

  res.render("apply-to-join-hmcts/index", {
    en,
    cy,
    reference: own.reference,
    caseState: own.state,
    hasConfirmation: own.state === "AWAITING_SPONSOR",
    sponsoredCases: sponsoredRows
  });
};

export const GET = [requireRole("citizen"), getHandler];
