import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.hoisted(() => vi.fn());
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  scopedDb: () => ({ db: { case: { findFirst } }, caseId: "case-uuid" })
}));

import { GET } from "./confirmation.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: { caseRef: "CMS-1" } } as unknown as Request;
  const res = { locals: { locale: "en" }, render: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => findFirst.mockReset());

describe("confirmation", () => {
  it("should render the case reference", async () => {
    findFirst.mockResolvedValue({ reference: "CMS-1" });
    const { req, res } = run();
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith("confirmation", expect.objectContaining({ reference: "CMS-1" }));
  });

  it("should 404 when the case is not visible", async () => {
    findFirst.mockResolvedValue(null);
    const { req, res } = run();
    await handler(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
