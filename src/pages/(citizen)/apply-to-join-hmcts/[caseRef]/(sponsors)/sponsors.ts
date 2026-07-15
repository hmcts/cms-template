import type { Response } from "express";
import { z } from "zod";
import { type ApprovedDeveloper, listApprovedDevelopers, loadSponsorParties, sponsorByRank } from "#case";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { fieldErrors } from "#zod-validation";
import { cy, en } from "./sponsors.i18n.js";

const BACK = "experience";
const NEXT = "check-answers";

// Messages are content keys resolved against the page content at render time.
const schema = z.object({
  sponsor1: z.string().trim().min(1, "sponsor1Required"),
  sponsor2: z.string().trim().min(1, "sponsor2Required")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const parties = await req.dbTx((db) => loadSponsorParties(db));
  render(req, res, developers, { sponsor1: sponsorByRank(parties, 1) ?? "", sponsor2: sponsorByRank(parties, 2) ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const allowed = new Set(developers.map((d) => d.userId));

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, developers, req.body, fieldErrors(parsed.error));
  }

  const { sponsor1, sponsor2 } = parsed.data;
  const errors: Record<string, string> = {};
  if (!allowed.has(sponsor1)) {
    errors.sponsor1 = "invalid";
  }
  if (!allowed.has(sponsor2)) {
    errors.sponsor2 = "invalid";
  }
  if (!errors.sponsor1 && !errors.sponsor2 && sponsor1 === sponsor2) {
    errors.sponsor2 = "distinct";
  }
  if (Object.keys(errors).length > 0) {
    return render(req, res, developers, req.body, errors);
  }

  // Write the two sponsor party rows in one transaction. Lock the case row
  // FOR UPDATE first: this serialises concurrent submits (a double-click no
  // longer races two delete-then-create pairs into a unique-violation — F7)
  // AND closes the race with application submission, which locks the same row
  // when it flips the state (F8). If the case has left DRAFT, membership is
  // frozen — bail rather than write picks that the already-granted RAS roles
  // wouldn't match. `requireCaseState` upstream reads a pre-gate snapshot; this
  // re-check inside the locked transaction is the authoritative one.
  // Upsert per (caseId, role, rank) keeps the write idempotent (docs/role-rework).
  const stillDraft = await req.dbTx(async (db) => {
    const [row] = await db.$queryRaw<{ state: CaseState }[]>`SELECT state FROM case_data WHERE id = ${req.caseId}::uuid FOR UPDATE`;
    if (!row || row.state !== CaseState.DRAFT) {
      return false;
    }
    const upsertRank = (rank: number, userId: string) =>
      db.caseParty.upsert({
        where: { caseId_role_rank: { caseId: req.caseId, role: "SPONSOR", rank } },
        update: { userId },
        create: { caseId: req.caseId, role: "SPONSOR", rank, userId }
      });
    // Clear a prior pick that now moves to the other rank before upserting, so
    // the (caseId, role, userId) unique constraint can't collide mid-write.
    await db.caseParty.deleteMany({ where: { caseId: req.caseId, role: "SPONSOR", userId: { in: [sponsor1, sponsor2] } } });
    await upsertRank(1, sponsor1);
    await upsertRank(2, sponsor2);
    return true;
  });

  if (!stillDraft) {
    return res.redirect(302, "/apply-to-join-hmcts");
  }

  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(
  req: RequestWithCaseState,
  res: Response,
  developers: ApprovedDeveloper[],
  values: Record<string, unknown>,
  errors: Record<string, string>
): void {
  const options = developers.map((d) => ({ value: d.userId, text: `${d.firstName} ${d.lastName}`.trim() }));
  res.render("sponsors", {
    en,
    cy,
    options,
    hasEnough: developers.length >= 2,
    values,
    errors,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}`
  });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
