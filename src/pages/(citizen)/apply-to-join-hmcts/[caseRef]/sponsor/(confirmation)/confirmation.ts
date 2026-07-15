import type { Response } from "express";
import { loadStatementContent, SPONSOR } from "#case";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./confirmation.i18n.js";

/**
 * Sponsor confirmation + view-your-statement. Readable in AWAITING_SPONSOR
 * (before the second sponsor endorses) and AWAITING_REVIEW (after) so a
 * returning sponsor still sees their confirmation once the case advanced.
 *
 * `loadStatementContent` reads through `req.dbTx` under the caller's row-role
 * scope, so it returns only *their* statement — never the other sponsor's.
 * This is the live row-level access demonstration (PROJECT_SPECIFICATION
 * § "User journey overview → Citizen").
 */
const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const statement = await req.dbTx((db) => loadStatementContent(db));
  res.render("sponsor-confirmation", { en, cy, reference: req.caseRef, statement: statement ?? "" });
};

export const GET = [prismaClient(), requireRole("citizen", [SPONSOR]), requireCaseState(CaseState.AWAITING_SPONSOR, CaseState.AWAITING_REVIEW), getHandler];
