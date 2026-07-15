import { assignCaseRole, type CcdCaseViewData, submitEvent } from "#ccd-client";
import type { CmsUser } from "#oidc";
import { type Application, CaseState, type ScopedClient } from "#prisma-client";
import { SPONSOR } from "../access/roles.js";
import { type ApplicantWithAddress, loadApplicant } from "../applicant/applicant-service.js";
import { EXPECTED_SPONSORS } from "../sponsor/sponsor.js";

/** The application answers for this case (RLS-scoped, via `req.dbTx`). */
export function loadApplication(db: ScopedClient): Promise<Application | null> {
  return db.application.findFirst();
}

/**
 * The case's sponsor party rows, ordered by rank (Sponsor 1, Sponsor 2, …).
 * Sponsor membership is service-owned data in `case_party`, not RAS capacity —
 * see docs/role-rework. Read RLS-scoped, via `req.dbTx`.
 */
export function loadSponsorParties(db: ScopedClient): Promise<{ userId: string; rank: number }[]> {
  return db.caseParty.findMany({ where: { role: "SPONSOR" }, select: { userId: true, rank: true }, orderBy: { rank: "asc" } });
}

/** The uid of the sponsor holding a given rank (1-based), or undefined. */
export function sponsorByRank(parties: { userId: string; rank: number }[], rank: number): string | undefined {
  return parties.find((p) => p.rank === rank)?.userId;
}

/** Every required answer is present (employment dates only when previously-worked is Yes). */
export function isApplicationComplete(applicant: ApplicantWithAddress, application: Application, sponsorCount: number): boolean {
  const nameOk = applicant.firstName && applicant.lastName;
  const dobOk = applicant.dateOfBirth;
  const addressOk = applicant.address?.line1 && applicant.address?.town && applicant.address?.postcode;
  const worked = application.previouslyWorkedAtHmcts;
  const employmentOk = worked === false || (worked === true && application.previousEmploymentFrom && application.previousEmploymentTo);
  const experienceOk = application.experience;
  const sponsorsOk = sponsorCount === EXPECTED_SPONSORS;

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
  // The chosen sponsors' uids, ordered by party rank. N-ready (the model
  // supports any number; the journey still collects two).
  sponsorUserIds: string[];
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
  const [applicant, application, sponsors, caseRow] = await Promise.all([
    loadApplicant(db),
    loadApplication(db),
    loadSponsorParties(db),
    db.case.findFirst({ select: { reference: true, ccdView: { select: { ccdRef: true } } } })
  ]);

  if (!applicant || !application || !caseRow?.ccdView?.ccdRef || !isApplicationComplete(applicant, application, sponsors.length)) {
    throw new ApplicationNotReadyError("application is not complete");
  }
  const ccdRef = caseRow.ccdView.ccdRef;
  const { firstName, lastName } = applicant;
  const dateSubmitted = new Date();

  await Promise.all([
    db.application.updateMany({ where: { caseId }, data: { dateSubmitted } }),
    db.ccdCaseView.updateMany({ where: { caseId }, data: { firstName, lastName, state: CaseState.AWAITING_SPONSOR } }),
    db.case.update({ where: { id: caseId }, data: { state: CaseState.AWAITING_SPONSOR } })
  ]);

  return {
    ccdRef,
    reference: caseRow.reference,
    firstName,
    lastName,
    dateSubmitted,
    sponsorUserIds: sponsors.map((s) => s.userId)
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
    // Ordering invariant (docs/role-rework): party rows are committed before
    // this RAS grant; on any future removal, revoke the role before deleting
    // the party row. Capacity only — the [SPONSOR] grant carries no slot number;
    // which sponsor a user is lives in `case_party`.
    for (const uid of submission.sponsorUserIds) {
      await assignCaseRole(uid, submission.ccdRef, SPONSOR);
    }
  } catch (cause) {
    throw new ApplicationSyncError(cause);
  }
}
