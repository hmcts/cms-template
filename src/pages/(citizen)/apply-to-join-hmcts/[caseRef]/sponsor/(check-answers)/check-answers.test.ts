import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadStatementContent = vi.hoisted(() => vi.fn());
const sponsorEndorsementStatus = vi.hoisted(() => vi.fn());
const confirmEndorsement = vi.hoisted(() => vi.fn());
const commitEndorsement = vi.hoisted(() => vi.fn());
const syncEndorsementToCcd = vi.hoisted(() => vi.fn());
const { ApplicationSyncError, ApplicationNotReadyError } = vi.hoisted(() => ({
  ApplicationSyncError: class extends Error {
    constructor(readonly cause: unknown) {
      super("sync failed");
    }
  },
  ApplicationNotReadyError: class extends Error {}
}));
vi.mock("#case", () => ({
  loadStatementContent,
  sponsorEndorsementStatus,
  confirmEndorsement,
  commitEndorsement,
  syncEndorsementToCcd,
  ApplicationSyncError,
  ApplicationNotReadyError,
  SPONSOR: "[SPONSOR]"
}));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET, POST } from "./check-answers.js";

const getHandler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;
const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(parties: string[] = ["party-1"]) {
  // req.dbTx runs its callback with a stub db and returns the result.
  const req = {
    params: { caseRef: "CMS-1" },
    caseId: "case-uuid",
    parties,
    user: { uid: "sponsor-1" },
    dbTx: (fn: (db: unknown) => unknown) => fn({})
  } as unknown as Request;
  const res = { render: vi.fn(), redirect: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadStatementContent.mockReset().mockResolvedValue("A saved statement.");
  sponsorEndorsementStatus.mockReset().mockResolvedValue({ endorsed: 1, required: 2, all: false });
  confirmEndorsement.mockReset().mockResolvedValue("ccd-1");
  commitEndorsement.mockReset().mockResolvedValue({ ccdRef: "ccd-1", completed: false });
  syncEndorsementToCcd.mockReset().mockResolvedValue(undefined);
});

describe("sponsor check-answers GET", () => {
  it("should render the saved statement", async () => {
    const { req, res } = run();
    await getHandler(req, res);
    expect(res.render).toHaveBeenCalledWith("sponsor-check-answers", expect.objectContaining({ statement: "A saved statement." }));
  });

  it("should render an empty statement when nothing has been saved yet", async () => {
    loadStatementContent.mockResolvedValue(null);
    const { req, res } = run();
    await getHandler(req, res);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("sponsor-check-answers", expect.objectContaining({ statement: "" }));
  });
});

describe("sponsor check-answers POST", () => {
  it("should confirm the endorsement, check completion, sync to CCD, and advance to confirmation", async () => {
    const { req, res } = run();
    await submit(req, res);
    // Confirmation (submittedAt) is stamped BEFORE the completion check reads it.
    expect(confirmEndorsement).toHaveBeenCalledWith({}, "case-uuid", "party-1");
    expect(sponsorEndorsementStatus).toHaveBeenCalledWith("case-uuid");
    expect(commitEndorsement).toHaveBeenCalledWith({}, "case-uuid", "ccd-1", { endorsed: 1, required: 2, all: false });
    expect(syncEndorsementToCcd).toHaveBeenCalledWith(req.user, { ccdRef: "ccd-1", completed: false });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsor/confirmation");
  });

  it("should still reach confirmation when CCD sync fails (local endorsement stands)", async () => {
    syncEndorsementToCcd.mockRejectedValue(new ApplicationSyncError(new Error("CCD down")));
    const { req, res } = run();
    await submit(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsor/confirmation");
  });

  it("should redirect back to statement when the caller holds no party on this case", async () => {
    const { req, res } = run([]);
    await submit(req, res);
    expect(confirmEndorsement).not.toHaveBeenCalled();
    expect(commitEndorsement).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsor/statement");
  });

  it("should redirect back to statement when no statement has been saved", async () => {
    confirmEndorsement.mockRejectedValue(new ApplicationNotReadyError());
    const { req, res } = run();
    await submit(req, res);
    expect(commitEndorsement).not.toHaveBeenCalled();
    expect(syncEndorsementToCcd).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/sponsor/statement");
  });
});
