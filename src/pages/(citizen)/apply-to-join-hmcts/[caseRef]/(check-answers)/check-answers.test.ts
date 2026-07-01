import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadApplicant = vi.hoisted(() => vi.fn());
const loadApplication = vi.hoisted(() => vi.fn());
const resolveSponsorNames = vi.hoisted(() => vi.fn());
const submitApplicationMock = vi.hoisted(() => vi.fn());
const isApplicationComplete = vi.hoisted(() => vi.fn());
const ApplicationSyncError = vi.hoisted(() => class ApplicationSyncError extends Error {});
vi.mock("#application", () => ({
  loadApplicant,
  loadApplication,
  resolveSponsorNames,
  submitApplication: submitApplicationMock,
  isApplicationComplete,
  ApplicationSyncError
}));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  scopedDb: () => ({ db: {}, caseId: "case-uuid" })
}));

import { POST } from "./check-answers.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: { caseRef: "CMS-1" }, user: { uid: "me" } } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadApplicant.mockReset().mockResolvedValue({});
  loadApplication.mockReset().mockResolvedValue({});
  resolveSponsorNames.mockReset().mockResolvedValue({});
  submitApplicationMock.mockReset().mockResolvedValue(undefined);
  isApplicationComplete.mockReset().mockReturnValue(true);
});

describe("check-answers submit", () => {
  it("should submit and redirect to confirmation when complete", async () => {
    const { req, res } = run();
    await submit(req, res);
    expect(submitApplicationMock).toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/confirmation");
  });

  it("should re-render (not submit) when the application is incomplete", async () => {
    isApplicationComplete.mockReturnValue(false);
    const { req, res } = run();
    await submit(req, res);
    expect(submitApplicationMock).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("check-answers", expect.anything());
  });

  it("should still reach confirmation when only the CCD sync failed (local is source of truth)", async () => {
    submitApplicationMock.mockRejectedValue(new ApplicationSyncError(new Error("ccd down")));
    const { req, res } = run();
    await submit(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/confirmation");
  });

  it("should propagate a non-sync error", async () => {
    submitApplicationMock.mockRejectedValue(new Error("boom"));
    const { req, res } = run();
    await expect(submit(req, res)).rejects.toThrow("boom");
  });
});
