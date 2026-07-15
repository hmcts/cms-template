import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET } from "./confirmation.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  // caseRef is set by requireCaseState — the handler just reads it.
  const req = { params: { caseRef: "CMS-1" }, caseRef: "CMS-1", caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, render: vi.fn() } as unknown as Response;
  return { req, res };
}

describe("confirmation", () => {
  it("should render the case reference set by requireCaseState", async () => {
    const { req, res } = run();
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith("confirmation", expect.objectContaining({ reference: "CMS-1" }));
  });
});
