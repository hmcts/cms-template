import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createDraftCase = vi.hoisted(() => vi.fn());
const findDraftCaseForCitizen = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ createDraftCase, findDraftCaseForCitizen }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));

import { POST } from "./start.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: {}, user: { uid: "me", accessToken: "t" } } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  createDraftCase.mockReset().mockResolvedValue({ caseRef: "CMS-9" });
  findDraftCaseForCitizen.mockReset().mockResolvedValue(undefined);
});

describe("start submit", () => {
  it("should create a case and enter the journey when no draft exists", async () => {
    const { req, res } = run();
    await submit(req, res);
    expect(createDraftCase).toHaveBeenCalledWith(req, req.user);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-9/name");
  });

  it("should NOT create a second case when a draft already exists — resume instead", async () => {
    findDraftCaseForCitizen.mockResolvedValue("CMS-EXISTING");
    const { req, res } = run();
    await submit(req, res);
    expect(createDraftCase).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-EXISTING/check-answers");
  });
});
