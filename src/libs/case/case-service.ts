import { randomUUID } from "node:crypto";
import { createCase } from "#ccd-client";
import type { CmsUser } from "#oidc";
import { CaseState, withBypass, withCase } from "#prisma-client";
import { CREATOR } from "./access/roles.js";

/** A newly created draft: the human reference and the CCD proxy id. Callers
 * refresh the case-role cache from `ccdId` (the session cache is CCD-keyed). */
export interface DraftCase {
  caseRef: string;
  ccdId: string;
}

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
 * Returns `ccdId` so the caller (a route handler) can `refreshCaseRoles`
 * to pull [CREATOR] into the session cache — that's session/request state,
 * not this service's concern.
 */
export async function createDraftCase(user: CmsUser): Promise<DraftCase> {
  const { caseRef, ccdId } = await createCase(user, {});

  const caseId = randomUUID();
  await withCase({ id: user.uid, roles: [CREATOR], parties: [] }, caseId, async (db) => {
    await db.case.create({ data: { id: caseId, reference: caseRef, state: CaseState.DRAFT } });
    await db.ccdCaseView.create({ data: { caseId, state: CaseState.DRAFT, ccdRef: ccdId } });
    await db.applicant.create({ data: { caseId, userId: user.uid } });
    await db.application.create({ data: { caseId } });
  });

  return { caseRef, ccdId };
}

/**
 * Create the local Case/Applicant/Application shell for a solicitor-created
 * draft and mirror it to CCD. The solicitor is the case [CREATOR] (createCase
 * is authorised for caseworker-cms-solicitor and CCD assigns [CREATOR] to the
 * authenticated principal), so the write model is identical to the citizen
 * shell — the difference is only *whose* identity the two userId-shaped columns
 * record:
 *
 * - `SolicitorDetails.solicitorUserId` = the solicitor's uid (who acted).
 * - `Applicant.userId` is left null: the developer being applied for is not
 *   captured as an IDAM identity in this flow. `listApprovedDevelopers` already
 *   excludes userId-less applicants, so such a case never becomes a selectable
 *   sponsor — the correct behaviour for now (no developer sub to grant a role
 *   to). See docs/ticket-9/SPECIFICATION.md.
 *
 * Returns `ccdId` for the caller to `refreshCaseRoles` (see `createDraftCase`).
 */
export async function createSolicitorDraftCase(user: CmsUser): Promise<DraftCase> {
  const { caseRef, ccdId } = await createCase(user, {});

  const caseId = randomUUID();
  await withCase({ id: user.uid, roles: [CREATOR], parties: [] }, caseId, async (db) => {
    await db.case.create({ data: { id: caseId, reference: caseRef, state: CaseState.DRAFT } });
    await db.ccdCaseView.create({ data: { caseId, state: CaseState.DRAFT, ccdRef: ccdId } });
    await db.applicant.create({ data: { caseId, userId: null } });
    // Application owns the SolicitorDetails FK, so create the details row first
    // and link by id — a scalar caseId + nested relation create can't be mixed.
    const solicitorDetails = await db.solicitorDetails.create({ data: { caseId, solicitorUserId: user.uid } });
    await db.application.create({ data: { caseId, solicitorDetailsId: solicitorDetails.id } });
  });

  return { caseRef, ccdId };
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
