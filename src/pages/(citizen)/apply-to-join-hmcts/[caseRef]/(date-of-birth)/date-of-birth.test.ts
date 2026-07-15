import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./date-of-birth.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { applicant: { update } };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res, submit: submit(req, res) };
}

beforeEach(() => update.mockReset().mockResolvedValue({}));

describe("date-of-birth submit", () => {
  it("should persist a valid past date and advance", async () => {
    const { req, res } = run({ "dob-day": "14", "dob-month": "3", "dob-year": "1990" });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { dateOfBirth: new Date(Date.UTC(1990, 2, 14)) } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/home-address");
  });

  it("should reject an impossible date", async () => {
    const { req, res } = run({ "dob-day": "31", "dob-month": "2", "dob-year": "1990" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("date-of-birth", expect.objectContaining({ errors: expect.objectContaining({ "dob-day": expect.any(String) }) }));
  });

  it("should reject an applicant younger than 16", async () => {
    const { req, res } = run({ "dob-day": "1", "dob-month": "1", "dob-year": "2020" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("date-of-birth", expect.objectContaining({ errors: expect.objectContaining({ "dob-day": expect.any(String) }) }));
  });

  it("should reject an empty date with a required message", async () => {
    const { req, res } = run({});
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalled();
  });
});
