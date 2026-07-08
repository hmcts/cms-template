import { beforeEach, describe, expect, it, vi } from "vitest";

const submitEvent = vi.hoisted(() => vi.fn());
const assignCaseRole = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ submitEvent, assignCaseRole }));

import type { Application } from "#prisma-client";
import type { ApplicantWithAddress } from "../applicant/applicant-service.js";
import { ApplicationNotReadyError, ApplicationSyncError, isApplicationComplete, submitApplication } from "./application-service.js";

function applicant(overrides: Partial<ApplicantWithAddress> = {}): ApplicantWithAddress {
  return {
    firstName: "Alex",
    lastName: "Citizen",
    dateOfBirth: new Date("1990-03-14"),
    address: { line1: "1 St", line2: null, town: "Town", postcode: "SW1A 1AA" },
    ...overrides
  } as ApplicantWithAddress;
}

function application(overrides: Partial<Application> = {}): Application {
  return {
    previouslyWorkedAtHmcts: false,
    previousEmploymentFrom: null,
    previousEmploymentTo: null,
    experience: "Experienced.",
    sponsor1UserId: "s1",
    sponsor2UserId: "s2",
    ...overrides
  } as Application;
}

// Stub db: submitApplication loads applicant/application/case, then writes.
function mockDb(over: { applicant?: ApplicantWithAddress | null; application?: Application | null; ccdRef?: string | null } = {}) {
  const $transaction = vi.fn().mockResolvedValue([]);
  return {
    applicant: { findFirst: vi.fn().mockResolvedValue("applicant" in over ? over.applicant : applicant()) },
    application: { findFirst: vi.fn().mockResolvedValue("application" in over ? over.application : application()), updateMany: vi.fn() },
    ccdCaseView: { updateMany: vi.fn() },
    case: { findFirst: vi.fn().mockResolvedValue({ reference: "CMS-1", ccdView: { ccdRef: over.ccdRef ?? "999" } }), update: vi.fn() },
    $transaction
  } as never;
}

const user = { uid: "u-1", accessToken: "t" } as never;
const tx = (db: never) => (db as unknown as { $transaction: ReturnType<typeof vi.fn> }).$transaction;

beforeEach(() => {
  submitEvent.mockReset().mockResolvedValue(undefined);
  assignCaseRole.mockReset().mockResolvedValue(undefined);
});

describe("isApplicationComplete", () => {
  it("should be true when everything is present and previously-worked is No", () => {
    expect(isApplicationComplete(applicant(), application())).toBe(true);
  });

  it("should require employment dates only when previously-worked is Yes", () => {
    expect(isApplicationComplete(applicant(), application({ previouslyWorkedAtHmcts: true }))).toBe(false);
    expect(
      isApplicationComplete(applicant(), application({ previouslyWorkedAtHmcts: true, previousEmploymentFrom: new Date(), previousEmploymentTo: new Date() }))
    ).toBe(true);
  });

  it("should be false when a required answer is missing", () => {
    expect(isApplicationComplete(applicant({ firstName: null }), application())).toBe(false);
    expect(isApplicationComplete(applicant(), application({ sponsor2UserId: null }))).toBe(false);
  });
});

describe("submitApplication", () => {
  it("should commit locally FIRST, then push the CCD event and both sponsor roles", async () => {
    const db = mockDb();

    await submitApplication(user, db, "case-uuid");

    expect(tx(db)).toHaveBeenCalledOnce();
    expect(submitEvent).toHaveBeenCalledWith(
      user,
      "999",
      "submitApplication",
      expect.objectContaining({ firstName: "Alex", caseReferenceShort: "CMS-1" }),
      "Application submitted"
    );
    expect(assignCaseRole).toHaveBeenCalledWith("s1", "999", "[SPONSOR_1]");
    expect(assignCaseRole).toHaveBeenCalledWith("s2", "999", "[SPONSOR_2]");
  });

  it("should throw ApplicationNotReadyError (before any write) when incomplete", async () => {
    const db = mockDb({ application: application({ sponsor1UserId: null, sponsor2UserId: null }) });

    await expect(submitApplication(user, db, "case-uuid")).rejects.toBeInstanceOf(ApplicationNotReadyError);
    expect(tx(db)).not.toHaveBeenCalled();
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should throw ApplicationNotReadyError when the applicant or application row is missing", async () => {
    const db = mockDb({ applicant: null });

    await expect(submitApplication(user, db, "case-uuid")).rejects.toBeInstanceOf(ApplicationNotReadyError);
    expect(tx(db)).not.toHaveBeenCalled();
    expect(submitEvent).not.toHaveBeenCalled();
  });

  it("should raise ApplicationSyncError (local write kept) when the CCD sync fails", async () => {
    const db = mockDb();
    submitEvent.mockRejectedValueOnce(new Error("ccd down"));

    await expect(submitApplication(user, db, "case-uuid")).rejects.toBeInstanceOf(ApplicationSyncError);
    expect(tx(db)).toHaveBeenCalledOnce();
  });
});
