import { beforeEach, describe, expect, it, vi } from "vitest";

const submitEvent = vi.hoisted(() => vi.fn());
const assignCaseRole = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ submitEvent, assignCaseRole }));

import type { Application } from "#prisma-client";
import type { ApplicantWithAddress } from "../applicant/applicant-service.js";
import {
  ApplicationNotReadyError,
  ApplicationSyncError,
  commitApplicationSubmission,
  isApplicationComplete,
  syncApplicationToCcd
} from "./application-service.js";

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
  return {
    applicant: { findFirst: vi.fn().mockResolvedValue("applicant" in over ? over.applicant : applicant()) },
    application: { findFirst: vi.fn().mockResolvedValue("application" in over ? over.application : application()), updateMany: vi.fn() },
    ccdCaseView: { updateMany: vi.fn() },
    case: { findFirst: vi.fn().mockResolvedValue({ reference: "CMS-1", ccdView: { ccdRef: over.ccdRef ?? "999" } }), update: vi.fn() }
  } as never;
}

const user = { uid: "u-1", accessToken: "t" } as never;
// The commit's terminal write (batched with the other two via Promise.all on
// the caller's scoped client, not a nested $transaction).
const commitWrite = (db: never) => (db as unknown as { case: { update: ReturnType<typeof vi.fn> } }).case.update;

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

describe("commitApplicationSubmission", () => {
  it("should commit the local transaction and return the CCD sync data", async () => {
    const db = mockDb();

    const submission = await commitApplicationSubmission(db, "case-uuid");

    expect(commitWrite(db)).toHaveBeenCalledOnce();
    expect(submission).toMatchObject({ ccdRef: "999", reference: "CMS-1", firstName: "Alex", sponsor1UserId: "s1", sponsor2UserId: "s2" });
    // No CCD calls here — those are the sync step's job.
    expect(submitEvent).not.toHaveBeenCalled();
    expect(assignCaseRole).not.toHaveBeenCalled();
  });

  it("should throw ApplicationNotReadyError (before any write) when incomplete", async () => {
    const db = mockDb({ application: application({ sponsor1UserId: null, sponsor2UserId: null }) });

    await expect(commitApplicationSubmission(db, "case-uuid")).rejects.toBeInstanceOf(ApplicationNotReadyError);
    expect(commitWrite(db)).not.toHaveBeenCalled();
  });

  it("should throw ApplicationNotReadyError when the applicant or application row is missing", async () => {
    const db = mockDb({ applicant: null });

    await expect(commitApplicationSubmission(db, "case-uuid")).rejects.toBeInstanceOf(ApplicationNotReadyError);
    expect(commitWrite(db)).not.toHaveBeenCalled();
  });
});

describe("syncApplicationToCcd", () => {
  const submission = {
    ccdRef: "999",
    reference: "CMS-1",
    firstName: "Alex",
    lastName: "Citizen",
    dateSubmitted: new Date("2026-01-02"),
    sponsor1UserId: "s1",
    sponsor2UserId: "s2"
  };

  it("should push the CCD event and both sponsor roles", async () => {
    await syncApplicationToCcd(user, submission);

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

  it("should raise ApplicationSyncError when the CCD sync fails", async () => {
    submitEvent.mockRejectedValueOnce(new Error("ccd down"));

    await expect(syncApplicationToCcd(user, submission)).rejects.toBeInstanceOf(ApplicationSyncError);
  });
});
