import { submitEvent } from "#ccd-client";
import type { CmsUser } from "#oidc";
import type { ScopedClient } from "#prisma-client";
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
 * Record a sponsor's endorsement locally, and — if this endorsement completed
 * the pair — advance the case to AWAITING_REVIEW. Must run inside `req.dbTx(...)`
 * so it commits before the caller renders/redirects and before the CCD sync;
 * no Postgres connection is held across the downstream HTTP calls.
 *
 * The local database is the system of record (PROJECT_SPECIFICATION § "Case
 * storage and synchronisation"). Steps:
 *
 *   1. Confirm the caller's supporting statement exists (row-role scoped — it
 *      was written on the statement page in a prior, already-committed request).
 *   2. If both sponsors have filed (`status.both`, computed by the caller under
 *      withBypass — the other sponsor's row is hidden from the caller's row-role
 *      scope), attempt the AWAITING_SPONSOR → AWAITING_REVIEW transition.
 *
 * The transition is a state-guarded `updateMany`: under READ COMMITTED, Postgres
 * row-locks serialise two concurrent completing submits, so exactly one flips
 * the row (count === 1) and "completes" the pair — the other re-checks its WHERE
 * against the committed AWAITING_REVIEW row and matches 0. That count, not the
 * shared `status` read, decides who fires `sponsorsComplete`, so it fires once.
 *
 * Returns `{ ccdRef, completed }` for the sync step. Throws `ApplicationNotReadyError`
 * (before any write) if there's no statement or no CCD reference.
 */
export async function commitEndorsement(db: ScopedClient, caseId: string, status: SponsorEndorsementStatus): Promise<EndorsementResult> {
  const content = (await loadStatementContent(db))?.trim();
  if (!content) {
    throw new ApplicationNotReadyError("no supporting statement to submit");
  }

  const caseRow = await db.case.findFirst({ select: { ccdView: { select: { ccdRef: true } } } });
  const ccdRef = caseRow?.ccdView?.ccdRef;
  if (!ccdRef) {
    throw new ApplicationNotReadyError("case has no CCD reference");
  }

  if (!status.both) {
    return { ccdRef, completed: false };
  }

  const { count } = await db.case.updateMany({ where: { id: caseId, state: "AWAITING_SPONSOR" }, data: { state: "AWAITING_REVIEW" } });
  const completed = count === 1;
  if (completed) {
    await db.ccdCaseView.updateMany({ where: { caseId }, data: { state: "AWAITING_REVIEW" } });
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
 * Upsert the caller's supporting statement. The row-role read/write policies
 * scope by the caller's role, so `findFirst` returns only their own row and
 * there is at most one to update. No `(caseId, role)` unique constraint exists,
 * so this is a read-then-write rather than a Prisma `upsert`.
 */
export async function saveStatement(db: ScopedClient, caseId: string, role: string, content: string): Promise<void> {
  const existing = await db.supportingStatement.findFirst({ select: { id: true } });
  if (existing) {
    await db.supportingStatement.update({ where: { id: existing.id }, data: { content } });
    return;
  }
  await db.supportingStatement.create({ data: { caseId, role, content } });
}

/** The caller's own supporting-statement content, if any (row-role scoped). */
export async function loadStatementContent(db: ScopedClient): Promise<string | null> {
  const row = await db.supportingStatement.findFirst({ select: { content: true } });
  return row?.content ?? null;
}
