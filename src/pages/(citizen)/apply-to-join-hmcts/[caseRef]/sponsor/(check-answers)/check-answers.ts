import type { Response } from "express";
import { ApplicationSyncError, commitEndorsement, loadStatementContent, sponsorEndorsementStatus, syncEndorsementToCcd } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./check-answers.i18n.js";

const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const content = await req.dbTx((db) => loadStatementContent(db));
  render(req, res, content ?? "");
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const statement = await req.dbTx((db) => loadStatementContent(db));
  if (!statement?.trim()) {
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`);
  }

  // Cross-role completion check (withBypass) runs BEFORE the scoped transaction
  // so the two connections are never held at once. The exactly-once transition
  // decision is made inside commitEndorsement, not off this read.
  const status = await sponsorEndorsementStatus(req.caseId);

  try {
    // Commit the endorsement locally, then mirror to CCD. Local is the system
    // of record, so a CCD-sync failure still proceeds to confirmation.
    const result = await req.dbTx((db) => commitEndorsement(db, req.caseId, status));
    await syncEndorsementToCcd(req.user, result);
  } catch (err) {
    if (!(err instanceof ApplicationSyncError)) {
      throw err;
    }
    console.error(`CCD sync failed for sponsor endorsement on case ${req.params.caseRef}:`, err.cause);
  }
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/confirmation`);
};

function render(req: RequestWithCaseState, res: Response, statement: string): void {
  res.render("sponsor-check-answers", {
    en,
    cy,
    statement,
    changeHref: `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`
  });
}

const guards = [prismaClient(), requireRole("citizen", SPONSOR_ROLES), requireCaseState("AWAITING_SPONSOR")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
