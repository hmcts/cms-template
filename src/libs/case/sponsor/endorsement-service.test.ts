import { beforeEach, describe, expect, it, vi } from "vitest";

const submitEvent = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ submitEvent }));

import type { CmsUser } from "#oidc";
import type { ScopedClient } from "#prisma-client";
import { ApplicationNotReadyError, ApplicationSyncError } from "../application/application-service.js";
import { commitEndorsement, saveStatement, syncEndorsementToCcd } from "./endorsement-service.js";
import type { SponsorEndorsementStatus } from "./sponsor.js";

const USER = { uid: "sponsor-1" } as CmsUser;
const BOTH: SponsorEndorsementStatus = { sponsor1: true, sponsor2: true, both: true };
const ONE: SponsorEndorsementStatus = { sponsor1: true, sponsor2: false, both: false };

// `transitioned` is the row count the state-guarded case.updateMany returns:
// 1 for the request that wins the AWAITING_SPONSOR → AWAITING_REVIEW flip, 0
// for a concurrent loser whose WHERE no longer matches.
function makeDb(overrides: Partial<Record<string, unknown>> = {}, transitioned = 1) {
  const statement = { content: "A thorough and genuine supporting statement." };
  return {
    supportingStatement: {
      findFirst: vi.fn().mockResolvedValue(statement),
      update: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockResolvedValue({})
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

describe("commitEndorsement", () => {
  it("should not transition and report completed=false on the first endorsement", async () => {
    const db = makeDb();

    const result = await commitEndorsement(db, "case-1", ONE);

    expect(db.case.updateMany).not.toHaveBeenCalled();
    expect(db.ccdCaseView.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ ccdRef: "ccd-1", completed: false });
    // No CCD calls in the commit step.
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should transition to AWAITING_REVIEW and report completed=true on the completing endorsement", async () => {
    const db = makeDb();

    const result = await commitEndorsement(db, "case-1", BOTH);

    expect(db.case.updateMany).toHaveBeenCalledWith({ where: { id: "case-1", state: "AWAITING_SPONSOR" }, data: { state: "AWAITING_REVIEW" } });
    expect(db.ccdCaseView.updateMany).toHaveBeenCalledWith({ where: { caseId: "case-1" }, data: { state: "AWAITING_REVIEW" } });
    expect(result).toEqual({ ccdRef: "ccd-1", completed: true });
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should report completed=false when a concurrent submit already made the transition", async () => {
    const db = makeDb({}, 0);

    const result = await commitEndorsement(db, "case-1", BOTH);

    // It attempted the guarded flip but matched 0 rows, so it does not own the
    // completion — no ccd mirror write, and the sync step won't fire sponsorsComplete.
    expect(db.case.updateMany).toHaveBeenCalledOnce();
    expect(db.ccdCaseView.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ ccdRef: "ccd-1", completed: false });
  });

  it("should throw ApplicationNotReadyError when no statement has been saved", async () => {
    const db = makeDb({ supportingStatement: { findFirst: vi.fn().mockResolvedValue(null) } });
    await expect(commitEndorsement(db, "case-1", BOTH)).rejects.toBeInstanceOf(ApplicationNotReadyError);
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
  it("should update the existing statement rather than create a second row", async () => {
    const db = makeDb({
      supportingStatement: { findFirst: vi.fn().mockResolvedValue({ id: "ss-1" }), update: vi.fn().mockResolvedValue({}), create: vi.fn() }
    });
    await saveStatement(db, "case-1", "[SPONSOR_1]", "updated content");
    expect(db.supportingStatement.update).toHaveBeenCalledWith({ where: { id: "ss-1" }, data: { content: "updated content" } });
    expect(db.supportingStatement.create).not.toHaveBeenCalled();
  });

  it("should create a statement with the caller's role when none exists", async () => {
    const db = makeDb({ supportingStatement: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn(), create: vi.fn().mockResolvedValue({}) } });
    await saveStatement(db, "case-1", "[SPONSOR_2]", "new content");
    expect(db.supportingStatement.create).toHaveBeenCalledWith({ data: { caseId: "case-1", role: "[SPONSOR_2]", content: "new content" } });
  });
});
