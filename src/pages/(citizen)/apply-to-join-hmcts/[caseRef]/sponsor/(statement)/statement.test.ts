import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadStatementContent = vi.hoisted(() => vi.fn());
const saveStatement = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ loadStatementContent, saveStatement, SPONSOR: "[SPONSOR]" }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET, POST } from "./statement.js";

const getHandler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;
const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>, parties: string[] = ["party-1"]) {
  const db = {};
  const req = {
    body,
    params: { caseRef: "CMS-1" },
    caseId: "case-uuid",
    caseRoles: ["[SPONSOR]"],
    parties,
    dbTx: (fn: (d: typeof db) => unknown) => fn(db)
  } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadStatementContent.mockReset().mockResolvedValue(null);
  saveStatement.mockReset().mockResolvedValue(undefined);
});

describe("sponsor statement GET", () => {
  it("should pre-fill the caller's existing statement", async () => {
    loadStatementContent.mockResolvedValue("My existing statement text.");
    const { req, res } = run({});
    await getHandler(req, res);
    expect(res.render).toHaveBeenCalledWith("statement", expect.objectContaining({ values: { statement: "My existing statement text." } }));
  });
});

describe("sponsor statement POST", () => {
  it("should save with the caller's own party id from the request, never the body", async () => {
    const { req, res } = run({ statement: "A genuine and thorough supporting statement.", partyId: "spoofed" }, ["party-1"]);
    await submit(req, res);
    expect(saveStatement).toHaveBeenCalledWith(expect.anything(), "case-uuid", "party-1", "A genuine and thorough supporting statement.");
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsor/check-answers");
  });

  it("should 403 when the caller holds no party row (belt and braces over RLS)", async () => {
    const { req, res } = run({ statement: "A genuine and thorough supporting statement." }, []);
    await submit(req, res);
    expect(saveStatement).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("should reject a statement shorter than 10 characters", async () => {
    const { req, res } = run({ statement: "short" });
    await submit(req, res);
    expect(saveStatement).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("statement", expect.objectContaining({ errors: expect.objectContaining({ statement: expect.any(String) }) }));
  });
});
