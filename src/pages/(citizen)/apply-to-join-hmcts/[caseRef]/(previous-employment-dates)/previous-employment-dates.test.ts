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

import { GET, POST } from "./previous-employment-dates.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;
const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown> = {}) {
  const db = { application: { update, findFirst } };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  update.mockReset().mockResolvedValue({});
  findFirst.mockReset();
});

describe("previous-employment-dates GET", () => {
  it("should redirect to experience when the applicant did not previously work at HMCTS", async () => {
    findFirst.mockResolvedValue({ previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null });
    const { req, res } = run();
    await handler(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/experience");
    expect(res.render).not.toHaveBeenCalled();
  });

  it("should render the form when they did", async () => {
    findFirst.mockResolvedValue({ previouslyWorkedAtHmcts: true, previousEmploymentFrom: null, previousEmploymentTo: null });
    const { req, res } = run();
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith("previous-employment-dates", expect.anything());
  });
});

describe("previous-employment-dates submit", () => {
  it("should persist valid dates and advance", async () => {
    const { req, res } = run({ "from-month": "3", "from-year": "2018", "to-month": "9", "to-year": "2020" });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({
      where: { caseId: "case-uuid" },
      data: { previousEmploymentFrom: new Date(Date.UTC(2018, 2, 1)), previousEmploymentTo: new Date(Date.UTC(2020, 8, 1)) }
    });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/experience");
  });

  it("should reject when the end date is before the start date", async () => {
    const { req, res } = run({ "from-month": "9", "from-year": "2020", "to-month": "3", "to-year": "2018" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(
      "previous-employment-dates",
      expect.objectContaining({ errors: expect.objectContaining({ "to-month": expect.any(String) }) })
    );
  });
});
