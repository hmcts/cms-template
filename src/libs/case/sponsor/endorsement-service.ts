import { submitEvent } from "#ccd-client";
import type { CmsUser } from "#oidc";
import { CaseState, type ScopedClient } from "#prisma-client";
import { ApplicationNotReadyError, ApplicationSyncError } from "../application/application-service.js";
import type { SponsorEndorsementStatus } from "./sponsor.js";

/**
 * What `commitEndorsement` hands to the CCD sync: the case's CCD id and whether
 * THIS endorsement completed the pair (so the sync fires `sponsorsComplete`
 * exactly once).
 */
export interface EndorsementResult {
  ccdRef: string;
  completed: boolean;
}

/**
 * Confirm the caller's endorsement: stamp `submittedAt` on their own supporting
 * statement (the draft written earlier on the statement page). This is the act
 * that counts toward completion — a saved-but-unconfirmed draft does NOT (F6,
 * docs/role-rework), so one sponsor confirming can no longer flip the case and
 * lock the other out of their own check-answers. Must run inside `req.dbTx(...)`.
 *
 * The update is @row-party scoped to the caller's own party (`partyId` comes
 * from `req.parties[0]`), so it can only ever touch their statement. Returns the
 * case's CCD reference for the downstream sync. Throws `ApplicationNotReadyError`
 * (before any write) if there's no non-empty statement or no CCD reference —
 * the caller redirects back to the statement page in that case.
 */
export async function confirmEndorsement(db: ScopedClient, caseId: string, partyId: string): Promise<string> {
  const content = (await loadStatementContent(db))?.trim();
  if (!content) {
    throw new ApplicationNotReadyError("no supporting statement to submit");
  }

  const caseRow = await db.case.findFirst({ select: { ccdView: { select: { ccdRef: true } } } });
  const ccdRef = caseRow?.ccdView?.ccdRef;
  if (!ccdRef) {
    throw new ApplicationNotReadyError("case has no CCD reference");
  }

  await db.supportingStatement.updateMany({ where: { caseId, partyId }, data: { submittedAt: new Date() } });
  return ccdRef;
}

/**
 * If every sponsor has confirmed (`status.all`, computed by the caller under
 * withBypass AFTER `confirmEndorsement` — the other sponsor's row is hidden
 * from the caller's @row-party scope), advance AWAITING_SPONSOR → AWAITING_REVIEW.
 * Must run inside `req.dbTx(...)`.
 *
 * The transition is a state-guarded `updateMany`: under READ COMMITTED, Postgres
 * row-locks serialise two concurrent completing submits, so exactly one flips
 * the row (count === 1) and "completes" the pair — the other re-checks its WHERE
 * against the committed AWAITING_REVIEW row and matches 0. That count, not the
 * shared `status` read, decides who fires `sponsorsComplete`, so it fires once.
 *
 * Returns `{ ccdRef, completed }` for the sync step.
 */
export async function commitEndorsement(db: ScopedClient, caseId: string, ccdRef: string, status: SponsorEndorsementStatus): Promise<EndorsementResult> {
  if (!status.all) {
    return { ccdRef, completed: false };
  }

  const { count } = await db.case.updateMany({ where: { id: caseId, state: CaseState.AWAITING_SPONSOR }, data: { state: CaseState.AWAITING_REVIEW } });
  const completed = count === 1;
  if (completed) {
    await db.ccdCaseView.updateMany({ where: { caseId }, data: { state: CaseState.AWAITING_REVIEW } });
  }

  return { ccdRef, completed };
}

/**
 * Mirror a committed endorsement to CCD (best-effort, holds no transaction):
 * always the per-sponsor `sponsorEndorsement` event; plus `sponsorsComplete`
 * only when this endorsement completed the pair, transitioning the proxy
 * AwaitingSponsor → AwaitingReview.
 *
 * On failure raises `ApplicationSyncError` — the local endorsement still
 * stands; we do NOT roll it back. No saga.
 */
export async function syncEndorsementToCcd(user: CmsUser, result: EndorsementResult): Promise<void> {
  try {
    await submitEvent(user, result.ccdRef, "sponsorEndorsement", {}, "Sponsor endorsement recorded");
    if (result.completed) {
      await submitEvent(user, result.ccdRef, "sponsorsComplete", {}, "Both sponsors endorsed");
    }
  } catch (cause) {
    throw new ApplicationSyncError(cause);
  }
}

/**
 * Upsert the caller's supporting statement, keyed by their party. The
 * `@@unique([caseId, partyId])` constraint (one statement per party) makes this
 * a real Prisma `upsert`; the @row-party write policy still denies a partyId the
 * caller doesn't hold in `app.party_ids`. See docs/CASE_FIELD_ACCESS.md.
 *
 * Editing content clears `submittedAt`: an already-confirmed statement that the
 * sponsor comes back and edits must be re-confirmed on check-answers before it
 * counts toward completion again (F6, docs/role-rework). Without this reset an
 * edited-but-never-reconfirmed statement would keep its stale confirmation and
 * could carry the case to AWAITING_REVIEW — the invariant submittedAt guards.
 */
export async function saveStatement(db: ScopedClient, caseId: string, partyId: string, content: string): Promise<void> {
  await db.supportingStatement.upsert({
    where: { caseId_partyId: { caseId, partyId } },
    update: { content, submittedAt: null },
    create: { caseId, partyId, content }
  });
}

/** The caller's own supporting-statement content, if any (row-role scoped). */
export async function loadStatementContent(db: ScopedClient): Promise<string | null> {
  const row = await db.supportingStatement.findFirst({ select: { content: true } });
  return row?.content ?? null;
}
