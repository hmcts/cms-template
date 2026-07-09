import type { Request, Response } from "express";
import { findCaseForCitizen, listSponsoredCases } from "#case";
import { refreshAllCaseRoles } from "#ccd-client";
import { type CmsSession, requireRole } from "#oidc";
import { cy, en } from "./index.i18n.js";

// Case roles that mean "you've been asked to sponsor this application".
const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

/**
 * Citizen home. Triages on the citizen's own case:
 *   no case / DRAFT → the ticket-6 start-or-resume page
 *   submitted        → the dashboard (own status + cases they sponsor)
 *
 * See docs/ticket-7/SPECIFICATION.md.
 */
const getHandler = async (req: Request, res: Response) => {
  const own = await findCaseForCitizen(req.user?.uid);
  if (!own || own.state === "DRAFT") {
    return res.redirect(302, "/apply-to-join-hmcts/start");
  }

  // Refresh the case-role cache once per dashboard view so a sponsor grant
  // made since login shows without re-login (ticket 5 caches at login only).
  // A RAS failure falls back to the cached grants rather than 500ing.
  try {
    await refreshAllCaseRoles(req);
  } catch (err) {
    console.error("Failed to refresh case roles for dashboard:", (err as Error).message);
  }

  const caseRoles = (req.session as CmsSession).caseRoles ?? {};
  const sponsoredCcdIds = Object.entries(caseRoles)
    .filter(([, roles]) => roles.some((r) => SPONSOR_ROLES.includes(r)))
    .map(([ccdId]) => ccdId);
  const sponsoredCases = await listSponsoredCases(sponsoredCcdIds);

  // Folder-qualified so nunjucks resolves THIS index.njk. The starter puts
  // every pages/ subdir on the search path root-first, so a bare "index"
  // resolves to the site-root pages/index.njk instead of the dashboard.
  res.render("apply-to-join-hmcts/index", {
    en,
    cy,
    reference: own.reference,
    caseState: own.state,
    hasConfirmation: own.state === "AWAITING_SPONSOR",
    sponsoredCases
  });
};

export const GET = [requireRole("citizen"), getHandler];
