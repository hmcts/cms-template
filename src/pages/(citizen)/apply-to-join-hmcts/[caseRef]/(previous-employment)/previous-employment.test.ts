import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./previous-employment.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { application: { update } };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => update.mockReset().mockResolvedValue({}));

describe("previous-employment submit", () => {
  it("should record Yes and route to the employment-dates page", async () => {
    const { req, res } = run({ previouslyWorked: "yes" });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { previouslyWorkedAtHmcts: true } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/previous-employment-dates");
  });

  it("should record No, clear any previously entered dates, and skip to experience", async () => {
    const { req, res } = run({ previouslyWorked: "no" });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({
      where: { caseId: "case-uuid" },
      data: { previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null }
    });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/experience");
  });

  it("should re-render with an error when nothing is selected", async () => {
    const { req, res } = run({});
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(
      "previous-employment",
      expect.objectContaining({ errors: expect.objectContaining({ previouslyWorked: expect.any(String) }) })
    );
  });
});
