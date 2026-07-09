import type { Response } from "express";
import { loadStatementContent } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./confirmation.i18n.js";

const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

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

export const GET = [prismaClient(), requireRole("citizen", SPONSOR_ROLES), requireCaseState("AWAITING_SPONSOR", "AWAITING_REVIEW"), getHandler];
