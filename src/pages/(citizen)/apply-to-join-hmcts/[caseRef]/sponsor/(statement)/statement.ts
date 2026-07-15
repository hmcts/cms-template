import type { Response } from "express";
import { z } from "zod";
import { loadStatementContent, SPONSOR, saveStatement } from "#case";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { singleFieldError } from "#zod-validation";
import { cy, en } from "./statement.i18n.js";

const BACK = "review";
const NEXT = "check-answers";
const MIN = 10;
const MAX = 2000;
const FORBIDDEN_LOCALS = {
  en: { title: "You do not have permission to view this page", back: "Return to start", signOut: "Sign out" },
  cy: { title: "Nid oes gennych ganiatâd i weld y dudalen hon", back: "Dychwelyd i'r dudalen ddechrau", signOut: "Allgofnodi" }
};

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
  // The caller's own case_party id, resolved by prismaClient() from the
  // service-owned party table — never a client value. Belt and braces: RLS
  // already denies a partyId not in app.party_ids. It becomes
  // supporting_statement.party_id. See docs/role-rework.
  const partyId = req.parties[0];
  if (!partyId) {
    return res.status(403).render("_errors/forbidden", FORBIDDEN_LOCALS);
  }
  await req.dbTx((db) => saveStatement(db, req.caseId, partyId, parsed.data.statement));
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/sponsor/${NEXT}`);
};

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

const guards = [prismaClient(), requireRole("citizen", [SPONSOR]), requireCaseState(CaseState.AWAITING_SPONSOR)];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
