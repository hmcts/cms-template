import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
const findFirst = vi.hoisted(() => vi.fn());
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./name.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function mockReqRes(body: Record<string, unknown>) {
  const db = { applicant: { update, findFirst } };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  update.mockReset().mockResolvedValue({});
  findFirst.mockReset();
});

describe("name submit", () => {
  it("should persist a trimmed name and advance to date-of-birth", async () => {
    const { req, res } = mockReqRes({ firstName: "  Alex ", lastName: "Citizen" });

    await submit(req, res);

    expect(update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { firstName: "Alex", lastName: "Citizen" } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/date-of-birth");
  });

  it("should re-render with field errors and not write when a name is blank", async () => {
    const { req, res } = mockReqRes({ firstName: "", lastName: "" });

    await submit(req, res);

    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(
      "name",
      expect.objectContaining({ errors: expect.objectContaining({ firstName: expect.any(String), lastName: expect.any(String) }) })
    );
  });

  it("should emit the content key for the too-long error (resolved to a message at render time)", async () => {
    const { req, res } = mockReqRes({ firstName: "a".repeat(101), lastName: "Citizen" });

    await submit(req, res);

    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("name", expect.objectContaining({ errors: expect.objectContaining({ firstName: "firstNameTooLong" }) }));
  });
});
