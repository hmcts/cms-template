import { assignCaseRole, type CcdCaseViewData, submitEvent } from "#ccd-client";
import type { CmsUser } from "#oidc";
import type { Address, Applicant, Application, ScopedClient } from "#prisma-client";

/** An `Applicant` with its `address` relation loaded (see `loadApplicant`). */
export type ApplicantWithAddress = Applicant & { address: Address | null };

/** The applicant's personal details for this case (RLS-scoped `req.db`). */
export function loadApplicant(db: ScopedClient): Promise<ApplicantWithAddress | null> {
  return db.applicant.findFirst({ include: { address: true } });
}

/** The application answers + chosen sponsors for this case (RLS-scoped `req.db`). */
export function loadApplication(db: ScopedClient): Promise<Application | null> {
  return db.application.findFirst();
}

/** Every required answer is present (employment dates only when previously-worked is Yes). */
export function isApplicationComplete(applicant: ApplicantWithAddress, application: Application): boolean {
  const nameOk = applicant.firstName && applicant.lastName;
  const dobOk = applicant.dateOfBirth;
  const addressOk = applicant.address?.line1 && applicant.address?.town && applicant.address?.postcode;
  const worked = application.previouslyWorkedAtHmcts;
  const employmentOk = worked === false || (worked === true && application.previousEmploymentFrom && application.previousEmploymentTo);
  const experienceOk = application.experience;
  const sponsorsOk = application.sponsor1UserId && !!application.sponsor2UserId;

  return !!(nameOk && dobOk && addressOk && employmentOk && experienceOk && sponsorsOk);
}

export class ApplicationNotReadyError extends Error {}

/**
 * The local case failed to sync to CCD after it was already committed as
 * AWAITING_SPONSOR. The submission stands (local is the system of record);
 * the CCD proxy + sponsor roles need reconciliation. Carries the underlying
 * cause for logging.
 */
export class ApplicationSyncError extends Error {
  constructor(readonly cause: unknown) {
    super("application submitted locally but CCD sync failed");
    this.name = "ApplicationSyncError";
  }
}

/**
 * Submit a completed draft. Self-contained: loads exactly what it needs from
 * the scoped client, so callers don't thread a case graph through.
 *
 * The local database is the system of record (see PROJECT_SPECIFICATION
 * § "Case storage and synchronisation"), so we commit locally FIRST, in one
 * transaction — that write *is* the submission:
 *
 *  1. Local transaction → AWAITING_SPONSOR + dateSubmitted + CcdCaseView.
 *  2. Mirror to CCD: `submitApplication` event + `assignCaseRole` ×2. Both
 *     are downstream sync of the local truth. `assignCaseRole` is idempotent;
 *     the CCD event is not, but a reconciler can tolerate the already-
 *     transitioned state.
 *
 * If step 2 fails the local submission still stands; we raise
 * `ApplicationSyncError` so the caller can log/surface it. We deliberately do
 * NOT roll the local state back to DRAFT — that would contradict "local is
 * the system of record" and lose the user's submission. Reconciliation is out
 * of scope here (no saga — see docs/ticket-6 "Out of scope").
 *
 * Throws `ApplicationNotReadyError` if the draft is incomplete (defence in
 * depth over the check-your-answers guard).
 */
export async function submitApplication(user: CmsUser, db: ScopedClient, caseId: string): Promise<void> {
  const [applicant, application, caseRow] = await Promise.all([
    loadApplicant(db),
    loadApplication(db),
    db.case.findFirst({ select: { reference: true, ccdView: { select: { ccdRef: true } } } })
  ]);

  if (!applicant || !application || !caseRow?.ccdView?.ccdRef || !isApplicationComplete(applicant, application)) {
    throw new ApplicationNotReadyError("application is not complete");
  }
  const ccdRef = caseRow.ccdView.ccdRef;
  const { firstName, lastName } = applicant;
  const { sponsor1UserId, sponsor2UserId } = application;
  const dateSubmitted = new Date();

  await db.$transaction([
    db.application.updateMany({ where: { caseId }, data: { dateSubmitted } }),
    db.ccdCaseView.updateMany({ where: { caseId }, data: { firstName, lastName, state: "AWAITING_SPONSOR" } }),
    db.case.update({ where: { id: caseId }, data: { state: "AWAITING_SPONSOR" } })
  ]);

  try {
    const ccdDelta: Partial<CcdCaseViewData> = {
      firstName: firstName ?? undefined,
      lastName: lastName ?? undefined,
      dateSubmitted: dateSubmitted.toISOString().slice(0, 10),
      caseReferenceShort: caseRow.reference
    };
    await submitEvent(user, ccdRef, "submitApplication", ccdDelta, "Application submitted");
    await assignCaseRole(sponsor1UserId as string, ccdRef, "[SPONSOR_1]");
    await assignCaseRole(sponsor2UserId as string, ccdRef, "[SPONSOR_2]");
  } catch (cause) {
    throw new ApplicationSyncError(cause);
  }
}
