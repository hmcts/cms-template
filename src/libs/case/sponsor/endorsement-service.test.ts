import { beforeEach, describe, expect, it, vi } from "vitest";

const submitEvent = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ submitEvent }));

import type { CmsUser } from "#oidc";
import type { ScopedClient } from "#prisma-client";
import { ApplicationNotReadyError, ApplicationSyncError } from "../application/application-service.js";
import { commitEndorsement, confirmEndorsement, saveStatement, syncEndorsementToCcd } from "./endorsement-service.js";
import type { SponsorEndorsementStatus } from "./sponsor.js";

const USER = { uid: "sponsor-1" } as CmsUser;
const BOTH: SponsorEndorsementStatus = { endorsed: 2, required: 2, all: true };
const ONE: SponsorEndorsementStatus = { endorsed: 1, required: 2, all: false };

// `transitioned` is the row count the state-guarded case.updateMany returns:
// 1 for the request that wins the AWAITING_SPONSOR → AWAITING_REVIEW flip, 0
// for a concurrent loser whose WHERE no longer matches.
function makeDb(overrides: Partial<Record<string, unknown>> = {}, transitioned = 1) {
  const statement = { content: "A thorough and genuine supporting statement." };
  return {
    supportingStatement: {
      findFirst: vi.fn().mockResolvedValue(statement),
      upsert: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    case: {
      findFirst: vi.fn().mockResolvedValue({ ccdView: { ccdRef: "ccd-1" } }),
      updateMany: vi.fn().mockResolvedValue({ count: transitioned })
    },
    ccdCaseView: { updateMany: vi.fn().mockResolvedValue({}) },
    ...overrides
  } as unknown as ScopedClient;
}

beforeEach(() => {
  submitEvent.mockReset().mockResolvedValue(undefined);
});

describe("confirmEndorsement", () => {
  it("should stamp submittedAt on the caller's own party statement and return the ccd ref", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = makeDb({
      supportingStatement: { findFirst: vi.fn().mockResolvedValue({ content: "genuine statement" }), updateMany }
    });

    const ccdRef = await confirmEndorsement(db, "case-1", "party-1");

    expect(updateMany).toHaveBeenCalledWith({ where: { caseId: "case-1", partyId: "party-1" }, data: { submittedAt: expect.any(Date) } });
    expect(ccdRef).toBe("ccd-1");
  });

  it("should throw ApplicationNotReadyError when no statement has been saved", async () => {
    const db = makeDb({ supportingStatement: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn() } });
    await expect(confirmEndorsement(db, "case-1", "party-1")).rejects.toBeInstanceOf(ApplicationNotReadyError);
  });

  it("should throw ApplicationNotReadyError when the case has no CCD reference", async () => {
    const db = makeDb({ case: { findFirst: vi.fn().mockResolvedValue({ ccdView: null }) } });
    await expect(confirmEndorsement(db, "case-1", "party-1")).rejects.toBeInstanceOf(ApplicationNotReadyError);
  });
});

describe("commitEndorsement", () => {
  it("should not transition and report completed=false when not all sponsors have confirmed", async () => {
    const db = makeDb();

    const result = await commitEndorsement(db, "case-1", "ccd-1", ONE);

    expect(db.case.updateMany).not.toHaveBeenCalled();
    expect(db.ccdCaseView.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ ccdRef: "ccd-1", completed: false });
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should transition to AWAITING_REVIEW and report completed=true on the completing endorsement", async () => {
    const db = makeDb();

    const result = await commitEndorsement(db, "case-1", "ccd-1", BOTH);

    expect(db.case.updateMany).toHaveBeenCalledWith({ where: { id: "case-1", state: "AWAITING_SPONSOR" }, data: { state: "AWAITING_REVIEW" } });
    expect(db.ccdCaseView.updateMany).toHaveBeenCalledWith({ where: { caseId: "case-1" }, data: { state: "AWAITING_REVIEW" } });
    expect(result).toEqual({ ccdRef: "ccd-1", completed: true });
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should report completed=false when a concurrent submit already made the transition", async () => {
    const db = makeDb({}, 0);

    const result = await commitEndorsement(db, "case-1", "ccd-1", BOTH);

    // It attempted the guarded flip but matched 0 rows, so it does not own the
    // completion — no ccd mirror write, and the sync step won't fire sponsorsComplete.
    expect(db.case.updateMany).toHaveBeenCalledOnce();
    expect(db.ccdCaseView.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ ccdRef: "ccd-1", completed: false });
  });
});

describe("syncEndorsementToCcd", () => {
  it("should fire only sponsorEndorsement when this endorsement did not complete the pair", async () => {
    await syncEndorsementToCcd(USER, { ccdRef: "ccd-1", completed: false });

    expect(submitEvent).toHaveBeenCalledTimes(1);
    expect(submitEvent).toHaveBeenCalledWith(USER, "ccd-1", "sponsorEndorsement", {}, expect.any(String));
  });

  it("should fire sponsorEndorsement then sponsorsComplete on the completing endorsement", async () => {
    await syncEndorsementToCcd(USER, { ccdRef: "ccd-1", completed: true });

    expect(submitEvent).toHaveBeenNthCalledWith(1, USER, "ccd-1", "sponsorEndorsement", {}, expect.any(String));
    expect(submitEvent).toHaveBeenNthCalledWith(2, USER, "ccd-1", "sponsorsComplete", {}, expect.any(String));
  });

  it("should raise ApplicationSyncError when CCD fails", async () => {
    submitEvent.mockRejectedValueOnce(new Error("CCD down"));

    await expect(syncEndorsementToCcd(USER, { ccdRef: "ccd-1", completed: true })).rejects.toBeInstanceOf(ApplicationSyncError);
  });
});

describe("saveStatement", () => {
  it("should upsert on (caseId, partyId) and clear submittedAt so an edit forces re-confirmation", async () => {
    const upsert = vi.fn().mockResolvedValue({});
    const db = makeDb({ supportingStatement: { upsert } });
    await saveStatement(db, "case-1", "party-1", "updated content");
    expect(upsert).toHaveBeenCalledWith({
      where: { caseId_partyId: { caseId: "case-1", partyId: "party-1" } },
      // update clears submittedAt: editing a confirmed statement must not keep
      // its stale confirmation (F6, docs/role-rework).
      update: { content: "updated content", submittedAt: null },
      create: { caseId: "case-1", partyId: "party-1", content: "updated content" }
    });
  });
});
