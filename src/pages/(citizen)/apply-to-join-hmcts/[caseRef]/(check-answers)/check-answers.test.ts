import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadApplicant = vi.hoisted(() => vi.fn());
const loadApplication = vi.hoisted(() => vi.fn());
const loadSponsorParties = vi.hoisted(() => vi.fn());
const resolveSponsorNames = vi.hoisted(() => vi.fn());
const commitApplicationSubmission = vi.hoisted(() => vi.fn());
const syncApplicationToCcd = vi.hoisted(() => vi.fn());
const isApplicationComplete = vi.hoisted(() => vi.fn());
const { ApplicationSyncError } = vi.hoisted(() => ({
  ApplicationSyncError: class extends Error {}
}));
vi.mock("#case", () => ({
  loadApplicant,
  loadApplication,
  loadSponsorParties,
  resolveSponsorNames,
  commitApplicationSubmission,
  syncApplicationToCcd,
  isApplicationComplete,
  ApplicationSyncError,
  // Pure helper — use the real logic, not a stub, since render() reads its result.
  sponsorByRank: (parties: { userId: string; rank: number }[], rank: number) => parties.find((p) => p.rank === rank)?.userId
}));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./check-answers.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  // req.dbTx runs its callback with a stub db and returns the result — the same
  // shape as the real runner (a withCase transaction that commits on return).
  const req = {
    params: { caseRef: "CMS-1" },
    user: { uid: "me" },
    dbTx: (fn: (db: unknown) => unknown) => fn({}),
    caseId: "case-uuid"
  } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadApplicant.mockReset().mockResolvedValue({});
  loadApplication.mockReset().mockResolvedValue({});
  loadSponsorParties.mockReset().mockResolvedValue([
    { userId: "s1", rank: 1 },
    { userId: "s2", rank: 2 }
  ]);
  resolveSponsorNames.mockReset().mockResolvedValue({});
  commitApplicationSubmission.mockReset().mockResolvedValue({ ccdRef: "999" });
  syncApplicationToCcd.mockReset().mockResolvedValue(undefined);
  isApplicationComplete.mockReset().mockReturnValue(true);
});

describe("check-answers submit", () => {
  it("should commit locally, sync to CCD, and redirect to confirmation", async () => {
    const { req, res } = run();
    await submit(req, res);
    expect(commitApplicationSubmission).toHaveBeenCalled();
    expect(syncApplicationToCcd).toHaveBeenCalledWith(req.user, { ccdRef: "999" });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/confirmation");
  });

  it("should re-render (not commit or sync) when the application is incomplete", async () => {
    isApplicationComplete.mockReturnValue(false);
    const { req, res } = run();
    await submit(req, res);
    expect(commitApplicationSubmission).not.toHaveBeenCalled();
    expect(syncApplicationToCcd).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("check-answers", expect.anything());
  });

  it("should still reach confirmation when only the CCD sync failed (local is source of truth)", async () => {
    syncApplicationToCcd.mockRejectedValue(new ApplicationSyncError(new Error("ccd down")));
    const { req, res } = run();
    await submit(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/confirmation");
  });

  it("should propagate a non-sync error", async () => {
    syncApplicationToCcd.mockRejectedValue(new Error("boom"));
    const { req, res } = run();
    await expect(submit(req, res)).rejects.toThrow("boom");
  });
});
