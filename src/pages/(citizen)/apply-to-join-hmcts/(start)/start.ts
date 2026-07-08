import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { createCase, refreshCaseRoles } from "#ccd-client";
import { requireRole } from "#oidc";
import { withBypass, withCase } from "#prisma-client";

const en = {
  title: "Apply to join HMCTS as a developer",
  intro: "Use this service to apply to join HMCTS as a developer. You will need to name two current HMCTS developers who will sponsor your application.",
  needHeading: "Before you start",
  needIntro: "You will need:",
  needs: [
    "your home address",
    "the dates of any previous employment at HMCTS",
    "the names of two HMCTS developers with an approved application who will sponsor you"
  ],
  start: "Start now",
  resumeTitle: "You have an application in progress",
  resumeIntro: "You started an application to join HMCTS. You can continue where you left off.",
  resume: "Continue your application"
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS fel datblygwr",
  intro:
    "Defnyddiwch y gwasanaeth hwn i wneud cais i ymuno â HMCTS fel datblygwr. Bydd angen i chi enwi dau ddatblygwr presennol yn HMCTS a fydd yn noddi eich cais.",
  needHeading: "Cyn i chi ddechrau",
  needIntro: "Bydd angen y canlynol arnoch:",
  needs: [
    "eich cyfeiriad cartref",
    "dyddiadau unrhyw gyflogaeth flaenorol yn HMCTS",
    "enwau dau ddatblygwr HMCTS sydd â chais wedi'i gymeradwyo a fydd yn eich noddi"
  ],
  start: "Dechrau nawr",
  resumeTitle: "Mae gennych gais ar y gweill",
  resumeIntro: "Fe wnaethoch chi ddechrau cais i ymuno â HMCTS. Gallwch barhau lle gwnaethoch chi adael.",
  resume: "Parhau â'ch cais"
};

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

  // CCD creates the proxy case and auto-assigns [CREATOR] to the user.
  const { caseRef, ccdId } = await createCase(user, {});

  // Local shell. The insert policies are case-scoped (case_id = app_case()),
  // not role-gated — minting the Case.id up front lets the create satisfy
  // the WITH CHECK for all three rows. [CREATOR] is passed only so the
  // audit trail records the right actor_roles.
  const caseId = randomUUID();
  await withCase({ id: user.uid, roles: ["[CREATOR]"] }, caseId, async (db) => {
    await db.case.create({ data: { id: caseId, reference: caseRef, state: "DRAFT" } });
    await db.ccdCaseView.create({ data: { caseId, state: "DRAFT", ccdRef: ccdId } });
    await db.applicant.create({ data: { caseId, userId: user.uid } });
    await db.application.create({ data: { caseId } });
  });

  // Pull [CREATOR] into the session cache (keyed by CCD id) so the
  // journey pages see it on the very next request.
  await refreshCaseRoles(req, ccdId);

  res.redirect(302, `/apply-to-join-hmcts/${caseRef}/name`);
};

/**
 * The reference of the citizen's in-progress DRAFT case, or undefined.
 *
 * Cross-case read: "any of my cases" can't be answered by per-case RLS
 * without a case id in hand, so this uses withBypass and filters by the
 * applicant's own uid. Returns nothing but the reference.
 */
async function findDraftCaseForCitizen(uid: string | undefined): Promise<string | undefined> {
  if (!uid) {
    return undefined;
  }
  return withBypass(async (db) => {
    const applicant = await db.applicant.findFirst({
      where: { userId: uid, case: { state: "DRAFT" } },
      select: { case: { select: { reference: true } } }
    });
    return applicant?.case.reference;
  });
}

export const GET = [requireRole("citizen"), getHandler];
export const POST = [requireRole("citizen"), postHandler];
