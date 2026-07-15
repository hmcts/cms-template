import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadStatementContent = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ loadStatementContent, SPONSOR: "[SPONSOR]" }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET } from "./confirmation.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: { caseRef: "CMS-1" }, caseRef: "CMS-1", dbTx: (fn: (db: unknown) => unknown) => fn({}) } as unknown as Request;
  const res = { render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => loadStatementContent.mockReset());

describe("sponsor confirmation", () => {
  it("should render the reference and the caller's own statement", async () => {
    loadStatementContent.mockResolvedValue("My submitted statement.");
    const { req, res } = run();
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith("sponsor-confirmation", expect.objectContaining({ reference: "CMS-1", statement: "My submitted statement." }));
  });
});
