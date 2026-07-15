import { CaseState, withBypass } from "#prisma-client";

// The number of sponsor parties a case requires. The journey collects exactly
// two, so this is the single rule for BOTH gates: submission (isApplicationComplete)
// and endorsement completion (sponsorEndorsementStatus). Gating the two on the
// same value avoids a case that can submit + receive RAS grants yet never
// complete (docs/role-rework F3/F9).
export const EXPECTED_SPONSORS = 2;

export interface ApprovedDeveloper {
  userId: string;
  firstName: string;
  lastName: string;
}

export interface SponsoredCase {
  reference: string;
  applicantName: string;
  state: CaseState;
  ccdRef: string;
  // Whether the *calling* sponsor has already filed their supporting statement
  // on this case. Lets the dashboard show "provide" vs "view" without a second
  // read. Party-matched (caller's uid → their case_party row → statement), so
  // populated under withBypass.
  callerHasEndorsed: boolean;
}

/**
 * Endorsement progress on a case, N-ready: how many distinct sponsor parties
 * have filed a statement versus how many sponsor parties there are.
 */
export interface SponsorEndorsementStatus {
  endorsed: number;
  required: number;
  all: boolean;
}

/**
 * Developers whose case is APPROVED — the pool a citizen can pick sponsors
 * from. Cross-case aggregate that per-case RLS can't serve, so it runs under
 * withBypass and returns only uid + name. Excludes the applicant themselves
 * and any candidate without a stored uid.
 */
export async function listApprovedDevelopers(excludeUid: string): Promise<ApprovedDeveloper[]> {
  return withBypass(async (db) => {
    const applicants = await db.applicant.findMany({
      where: { userId: { not: null }, case: { state: CaseState.APPROVED } },
      select: { userId: true, firstName: true, lastName: true }
    });
    return applicants
      .filter((a) => a.userId && a.userId !== excludeUid)
      .map((a) => ({ userId: a.userId as string, firstName: a.firstName ?? "", lastName: a.lastName ?? "" }));
  });
}

/**
 * The local cases a citizen sponsors, resolved from the CCD ids their session
 * caseRoles grant [SPONSOR] on. Cross-case aggregate (no local case id in hand,
 * and the sponsor doesn't hold [CREATOR]) → withBypass; returns only the
 * applicant name + reference + state a sponsor may already read. CCD ids with
 * no matching local case are skipped. `callerHasEndorsed` is party-matched:
 * the caller's uid → their `case_party` row on that case → whether a statement
 * for that party exists. Ordered by applicant name for determinism.
 */
export async function listSponsoredCases(callerUid: string, ccdIds: string[]): Promise<SponsoredCase[]> {
  if (ccdIds.length === 0) {
    return [];
  }
  return withBypass(async (db) => {
    const views = await db.ccdCaseView.findMany({
      where: { ccdRef: { in: ccdIds } },
      select: {
        ccdRef: true,
        case: {
          select: {
            reference: true,
            state: true,
            applicant: { select: { firstName: true, lastName: true } },
            parties: {
              where: { role: "SPONSOR", userId: callerUid },
              select: { supportingStatements: { where: { submittedAt: { not: null } }, select: { id: true } } }
            }
          }
        }
      }
    });
    return views
      .filter((v): v is typeof v & { ccdRef: string; case: NonNullable<typeof v.case> } => !!v.ccdRef && !!v.case)
      .map((v) => ({
        reference: v.case.reference,
        state: v.case.state,
        ccdRef: v.ccdRef,
        applicantName: `${v.case.applicant?.firstName ?? ""} ${v.case.applicant?.lastName ?? ""}`.trim(),
        callerHasEndorsed: v.case.parties.some((p) => p.supportingStatements.length > 0)
      }))
      .sort((a, b) => a.applicantName.localeCompare(b.applicantName));
  });
}

/**
 * Endorsement progress on a case: distinct sponsor parties that have CONFIRMED
 * (statement.submittedAt set on check-answers, not merely drafted) vs the number
 * of sponsor parties. Cross-party aggregate (each sponsor's @row-party scope
 * hides the others) → withBypass. Returns only counts, nothing a sponsor
 * couldn't already infer — no statement content.
 *
 * `all` is true only when every sponsor party has confirmed AND the full
 * expected set is present (F6/F9, docs/role-rework): a drafted-but-unconfirmed
 * statement never completes the case, and a degenerate one-sponsor case never
 * flips off a single endorsement.
 */
export async function sponsorEndorsementStatus(caseId: string): Promise<SponsorEndorsementStatus> {
  return withBypass(async (db) => {
    const [parties, statements] = await Promise.all([
      db.caseParty.findMany({ where: { caseId, role: "SPONSOR" }, select: { id: true } }),
      db.supportingStatement.findMany({ where: { caseId, submittedAt: { not: null } }, select: { partyId: true } })
    ]);
    const sponsorIds = new Set(parties.map((p) => p.id));
    const endorsed = new Set(statements.map((s) => s.partyId).filter((id) => sponsorIds.has(id))).size;
    const required = sponsorIds.size;
    return { endorsed, required, all: required === EXPECTED_SPONSORS && endorsed === required };
  });
}

/**
 * Map sponsor uids to display names for the check-your-answers summary.
 * Cross-case read (the sponsors belong to other cases) → withBypass.
 */
export async function resolveSponsorNames(uids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const wanted = uids.filter((u): u is string => !!u);
  if (wanted.length === 0) {
    return {};
  }
  return withBypass(async (db) => {
    const rows = await db.applicant.findMany({ where: { userId: { in: wanted } }, select: { userId: true, firstName: true, lastName: true } });
    return Object.fromEntries(rows.filter((r) => r.userId).map((r) => [r.userId as string, `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim()]));
  });
}
