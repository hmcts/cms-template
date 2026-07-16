import config from "config";
import type { Response } from "express";
import { CREATOR, loadApplicant, loadApplication, loadSponsorParties, resolveSponsorNames, sponsorByRank } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithScopedDb } from "#prisma-client";
import { xuiCaseDetailsUrl } from "#xui-bridge";
import { cy, en } from "./case-view.i18n.js";

/**
 * Read-only view of a past application a solicitor created. The target XUI
 * deep-links to via `ext:viewCase → /solicitor/case/{caseRef}` (ticket 3), and
 * the mirror of the applicant check-answers summary without the Change links,
 * submit, or state guard — a view renders in every state. Access is gated to
 * the case [CREATOR]; gate 3 grants the creator read on every field, so the
 * scoped read returns the whole graph unmasked. See docs/ticket-10.
 */
const getHandler = async (req: RequestWithScopedDb, res: Response) => {
  const { applicant, application, sponsors, solicitorDetails, review, caseRow } = await req.dbTx(async (db) => ({
    applicant: await loadApplicant(db),
    application: await loadApplication(db),
    sponsors: await loadSponsorParties(db),
    solicitorDetails: await db.solicitorDetails.findFirst({ select: { firmName: true, sraNumber: true } }),
    review: await db.review.findFirst({ select: { outcome: true, outcomeReason: true, decidedAt: true } }),
    caseRow: await db.case.findFirst({ select: { state: true, ccdView: { select: { ccdRef: true } } } })
  }));

  const sponsorNames = await resolveSponsorNames([sponsorByRank(sponsors, 1), sponsorByRank(sponsors, 2)]);
  const xuiRef = caseRow?.ccdView?.ccdRef ?? req.caseRef;
  const returnUrl = xuiCaseDetailsUrl(xuiRef, config.get<string>("xui.baseUri"));

  res.render("solicitor-case-view", {
    en,
    cy,
    reference: req.caseRef,
    state: caseRow?.state,
    applicant,
    application,
    solicitorDetails,
    review,
    sponsor1Name: sponsorNames[sponsorByRank(sponsors, 1) ?? ""],
    sponsor2Name: sponsorNames[sponsorByRank(sponsors, 2) ?? ""],
    returnUrl
  });
};

// prismaClient() first so it resolves req.caseRoles from the session cache;
// the case-role form of requireRole reads it (unresolved case → 404, wrong
// solicitor → 403). Same ordering as the sponsor review page.
export const GET = [prismaClient(), requireRole("solicitor", [CREATOR]), getHandler];
