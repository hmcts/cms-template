import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./experience.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { application: { update } };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => update.mockReset().mockResolvedValue({}));

describe("experience submit", () => {
  it("should persist experience and advance to sponsors", async () => {
    const { req, res } = run({ experience: "I have plenty of relevant experience." });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { experience: "I have plenty of relevant experience." } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsors");
  });

  it("should reject text shorter than 10 characters", async () => {
    const { req, res } = run({ experience: "short" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("experience", expect.objectContaining({ errors: expect.objectContaining({ experience: expect.any(String) }) }));
  });
});
