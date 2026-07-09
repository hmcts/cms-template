import { assignCaseRole, type CcdCaseViewData, submitEvent } from "#ccd-client";
import type { CmsUser } from "#oidc";
import type { Application, ScopedClient } from "#prisma-client";
import { type ApplicantWithAddress, loadApplicant } from "../applicant/applicant-service.js";

/** The application answers + chosen sponsors for this case (RLS-scoped, via `req.dbTx`). */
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
 * What `commitApplicationSubmission` hands to the CCD sync: everything the
 * downstream mirror needs, read once inside the local transaction so the sync
 * step touches no database.
 */
export interface ApplicationSubmission {
  ccdRef: string;
  reference: string;
  firstName: string | null;
  lastName: string | null;
  dateSubmitted: Date;
  sponsor1UserId: string;
  sponsor2UserId: string;
}

/**
 * Commit a completed draft locally. The local database is the system of record
 * (see PROJECT_SPECIFICATION § "Case storage and synchronisation"), so this
 * write *is* the submission: AWAITING_SPONSOR + dateSubmitted + CcdCaseView, in
 * one transaction. Must run inside `req.dbTx(...)` so it commits before the
 * caller renders/redirects and before the CCD sync — no Postgres connection is
 * held across the downstream HTTP calls.
 *
 * Returns the data `syncApplicationToCcd` needs. Throws `ApplicationNotReadyError`
 * if the draft is incomplete (defence in depth over the check-answers guard),
 * before writing anything.
 */
export async function commitApplicationSubmission(db: ScopedClient, caseId: string): Promise<ApplicationSubmission> {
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

  await Promise.all([
    db.application.updateMany({ where: { caseId }, data: { dateSubmitted } }),
    db.ccdCaseView.updateMany({ where: { caseId }, data: { firstName, lastName, state: "AWAITING_SPONSOR" } }),
    db.case.update({ where: { id: caseId }, data: { state: "AWAITING_SPONSOR" } })
  ]);

  return {
    ccdRef,
    reference: caseRow.reference,
    firstName,
    lastName,
    dateSubmitted,
    sponsor1UserId: sponsor1UserId as string,
    sponsor2UserId: sponsor2UserId as string
  };
}

/**
 * Mirror a committed submission to CCD: `submitApplication` event + two
 * `assignCaseRole` calls. Pure downstream sync of the local truth, run AFTER
 * the local commit and holding no transaction. `assignCaseRole` is idempotent;
 * the CCD event is not, but a reconciler can tolerate the already-transitioned
 * state.
 *
 * On failure raises `ApplicationSyncError` so the caller can log/surface it.
 * The local submission still stands — we deliberately do NOT roll it back
 * (that would contradict "local is the system of record" and lose the user's
 * submission). Reconciliation is out of scope (no saga).
 */
export async function syncApplicationToCcd(user: CmsUser, submission: ApplicationSubmission): Promise<void> {
  try {
    // TODO: ultimately this would be replaced with an indexer
    const ccdDelta: Partial<CcdCaseViewData> = {
      firstName: submission.firstName ?? undefined,
      lastName: submission.lastName ?? undefined,
      dateSubmitted: submission.dateSubmitted.toISOString().slice(0, 10),
      caseReferenceShort: submission.reference
    };
    await submitEvent(user, submission.ccdRef, "submitApplication", ccdDelta, "Application submitted");
    await assignCaseRole(submission.sponsor1UserId, submission.ccdRef, "[SPONSOR_1]");
    await assignCaseRole(submission.sponsor2UserId, submission.ccdRef, "[SPONSOR_2]");
  } catch (cause) {
    throw new ApplicationSyncError(cause);
  }
}
