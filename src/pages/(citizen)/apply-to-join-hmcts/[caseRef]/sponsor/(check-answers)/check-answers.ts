import type { Response } from "express";
import {
  ApplicationNotReadyError,
  ApplicationSyncError,
  commitEndorsement,
  confirmEndorsement,
  loadStatementContent,
  SPONSOR,
  sponsorEndorsementStatus,
  syncEndorsementToCcd
} from "#case";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./check-answers.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const content = await req.dbTx((db) => loadStatementContent(db));
  render(req, res, content ?? "");
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const partyId = req.parties[0];
  if (!partyId) {
    return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`);
  }

  try {
    // Stamp the caller's own confirmation (submittedAt) — this is what counts
    // toward completion, not the earlier draft save (F6, docs/role-rework). The
    // completion check then runs AFTER that commit so it counts this sponsor;
    // the exactly-once transition decision is made inside commitEndorsement via
    // a state-guarded update, not off this read.
    const ccdRef = await req.dbTx((db) => confirmEndorsement(db, req.caseId, partyId));
    const status = await sponsorEndorsementStatus(req.caseId);
    const result = await req.dbTx((db) => commitEndorsement(db, req.caseId, ccdRef, status));
    await syncEndorsementToCcd(req.user, result);
  } catch (err) {
    if (err instanceof ApplicationNotReadyError) {
      return res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/statement`);
    }
    // Local is the system of record, so a CCD-sync failure still proceeds to
    // confirmation; anything else propagates.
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

const guards = [prismaClient(), requireRole("citizen", [SPONSOR]), requireCaseState(CaseState.AWAITING_SPONSOR)];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
