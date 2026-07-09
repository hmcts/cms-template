import type { Response } from "express";
import { z } from "zod";
import { loadStatementContent, saveStatement } from "#case";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { singleFieldError } from "#zod-validation";
import { cy, en } from "./statement.i18n.js";

const BACK = "review";
const NEXT = "check-answers";
const MIN = 10;
const MAX = 2000;
const SPONSOR_ROLES = ["[SPONSOR_1]", "[SPONSOR_2]"];

const schema = z.object({
  statement: z.string().trim().min(1, "required").min(MIN, "tooShort").max(MAX, "tooLong")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const content = await req.dbTx((db) => loadStatementContent(db));
  render(req, res, { statement: content ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, { statement: singleFieldError(parsed.error) });
  }
  // The caller's own case role, resolved by prismaClient() from the session
  // and gated by requireRole — never a client value. It becomes
  // supporting_statement.role and must satisfy the row policy `role = ANY(app_roles())`.
  const role = sponsorRole(req.caseRoles);
  await req.dbTx((db) => saveStatement(db, req.caseId, role, parsed.data.statement));
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/${NEXT}`);
};

// A sponsor holds exactly one slot in practice (the two slots go to two
// distinct people at submit); if both are somehow present, prefer SPONSOR_1.
function sponsorRole(roles: string[]): string {
  return roles.includes("[SPONSOR_1]") ? "[SPONSOR_1]" : "[SPONSOR_2]";
}

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("statement", {
    en,
    cy,
    values,
    errors,
    minLength: MIN,
    maxLength: MAX,
    maxlength: MAX,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/${BACK}`
  });
}

const guards = [prismaClient(), requireRole("citizen", SPONSOR_ROLES), requireCaseState("AWAITING_SPONSOR")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
