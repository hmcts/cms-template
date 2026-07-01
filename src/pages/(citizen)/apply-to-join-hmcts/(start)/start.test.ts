import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createCase = vi.hoisted(() => vi.fn());
const refreshCaseRoles = vi.hoisted(() => vi.fn());
const applicantFindFirst = vi.hoisted(() => vi.fn());
const withCaseImpl = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ createCase, refreshCaseRoles }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  withBypass: (fn: (db: unknown) => unknown) => fn({ applicant: { findFirst: applicantFindFirst } }),
  withCase: withCaseImpl
}));

import { POST } from "./start.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: {}, user: { uid: "me", accessToken: "t" } } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  createCase.mockReset().mockResolvedValue({ caseRef: "CMS-9", ccdId: "999" });
  refreshCaseRoles.mockReset().mockResolvedValue(undefined);
  applicantFindFirst.mockReset().mockResolvedValue(null);
  withCaseImpl
    .mockReset()
    .mockImplementation(async (_u: unknown, _id: string, fn: (db: unknown) => unknown) =>
      fn({ case: { create: vi.fn() }, ccdCaseView: { create: vi.fn() }, applicant: { create: vi.fn() }, application: { create: vi.fn() } })
    );
});

describe("start submit", () => {
  it("should create a case, refresh roles, and enter the journey when no draft exists", async () => {
    const { req, res } = run();
    await submit(req, res);
    expect(createCase).toHaveBeenCalledOnce();
    expect(refreshCaseRoles).toHaveBeenCalledWith(req, "999");
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-9/name");
  });

  it("should NOT create a second case when a draft already exists — resume instead", async () => {
    applicantFindFirst.mockResolvedValue({ case: { reference: "CMS-EXISTING" } });
    const { req, res } = run();
    await submit(req, res);
    expect(createCase).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-EXISTING/check-answers");
  });
});
