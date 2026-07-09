import { type CaseState, withBypass } from "#prisma-client";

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
  // Which sponsor roles have already filed a supporting statement on this
  // case. Lets the dashboard show "provide" vs "view" for the caller's own
  // role without a second read. Cross-role, so populated under withBypass.
  endorsedRoles: string[];
}

export interface SponsorEndorsementStatus {
  sponsor1: boolean;
  sponsor2: boolean;
  both: boolean;
}

const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

/**
 * Developers whose case is APPROVED — the pool a citizen can pick sponsors
 * from. Cross-case aggregate that per-case RLS can't serve, so it runs under
 * withBypass and returns only uid + name. Excludes the applicant themselves
 * and any candidate without a stored uid.
 */
export async function listApprovedDevelopers(excludeUid: string): Promise<ApprovedDeveloper[]> {
  return withBypass(async (db) => {
    const applicants = await db.applicant.findMany({
      where: { userId: { not: null }, case: { state: "APPROVED" } },
      select: { userId: true, firstName: true, lastName: true }
    });
    return applicants
      .filter((a) => a.userId && a.userId !== excludeUid)
      .map((a) => ({ userId: a.userId as string, firstName: a.firstName ?? "", lastName: a.lastName ?? "" }));
  });
}

/**
 * The local cases a citizen sponsors, resolved from the CCD ids their session
 * caseRoles grant [SPONSOR_1|2] on. Cross-case aggregate (no local case id in
 * hand, and the sponsor doesn't hold [CREATOR]) → withBypass; returns only the
 * applicant name + reference + state that [SPONSOR_1|2] may already read.
 * CCD ids with no matching local case are skipped (a grant could exist for a
 * case not mirrored locally). Ordered by applicant name for determinism.
 */
export async function listSponsoredCases(ccdIds: string[]): Promise<SponsoredCase[]> {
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
            supportingStatements: { select: { role: true } }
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
        endorsedRoles: v.case.supportingStatements.map((s) => s.role).filter((r) => SPONSOR_ROLES.includes(r))
      }))
      .sort((a, b) => a.applicantName.localeCompare(b.applicantName));
  });
}

/**
 * Which sponsor slots have filed a supporting statement on this case. The
 * caller's own row-role scope hides the other sponsor's row, so "have both
 * endorsed?" is a cross-role aggregate → withBypass. Returns only presence
 * booleans, nothing a sponsor couldn't already infer — no statement content.
 */
export async function sponsorEndorsementStatus(caseId: string): Promise<SponsorEndorsementStatus> {
  return withBypass(async (db) => {
    const rows = await db.supportingStatement.findMany({ where: { caseId }, select: { role: true } });
    const roles = new Set(rows.map((r) => r.role));
    const sponsor1 = roles.has("[SPONSOR_1]");
    const sponsor2 = roles.has("[SPONSOR_2]");
    return { sponsor1, sponsor2, both: sponsor1 && sponsor2 };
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
