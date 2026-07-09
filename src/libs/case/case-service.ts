import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { createCase, refreshCaseRoles } from "#ccd-client";
import type { CmsUser } from "#oidc";
import { type CaseState, withBypass, withCase } from "#prisma-client";

/**
 * Create the local Case/Applicant/Application shell for a new draft and
 * mirror it to CCD. CCD creates the proxy case first and auto-assigns
 * [CREATOR] to the user; the local write follows using the same case id.
 *
 * The insert policies are case-scoped (case_id = app_case()), not
 * role-gated — minting the Case.id up front lets the create satisfy the
 * WITH CHECK for all three rows. [CREATOR] is passed only so the audit
 * trail records the right actor_roles.
 *
 * Pulls [CREATOR] into the session cache (keyed by CCD id) afterwards so
 * the journey pages see it on the very next request.
 */
export async function createDraftCase(req: Request, user: CmsUser): Promise<{ caseRef: string }> {
  const { caseRef, ccdId } = await createCase(user, {});

  const caseId = randomUUID();
  await withCase({ id: user.uid, roles: ["[CREATOR]"] }, caseId, async (db) => {
    await db.case.create({ data: { id: caseId, reference: caseRef, state: "DRAFT" } });
    await db.ccdCaseView.create({ data: { caseId, state: "DRAFT", ccdRef: ccdId } });
    await db.applicant.create({ data: { caseId, userId: user.uid } });
    await db.application.create({ data: { caseId } });
  });

  await refreshCaseRoles(req, ccdId);

  return { caseRef };
}

/**
 * The citizen's case (reference + state) regardless of state, or undefined.
 *
 * Cross-case read: "any of my cases" can't be answered by per-case RLS
 * without a case id in hand, so this uses withBypass and filters by the
 * applicant's own uid. Returns only the reference and state — the dashboard
 * triages on state, the start page on presence.
 */
export async function findCaseForCitizen(uid: string | undefined): Promise<{ reference: string; state: CaseState } | undefined> {
  if (!uid) {
    return undefined;
  }
  return withBypass(async (db) => {
    const applicant = await db.applicant.findFirst({
      where: { userId: uid },
      select: { case: { select: { reference: true, state: true } } }
    });
    return applicant?.case;
  });
}

/**
 * The reference of the citizen's in-progress DRAFT case, or undefined.
 * Thin wrapper over findCaseForCitizen so the two share one bypass read.
 */
export async function findDraftCaseForCitizen(uid: string | undefined): Promise<string | undefined> {
  const found = await findCaseForCitizen(uid);
  return found?.state === "DRAFT" ? found.reference : undefined;
}
