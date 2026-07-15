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
    ...overrides
  } as Application;
}

const TWO_SPONSORS = [
  { userId: "s1", rank: 1 },
  { userId: "s2", rank: 2 }
];

// Stub db: submitApplication loads applicant/application/sponsors/case, then writes.
function mockDb(
  over: {
    applicant?: ApplicantWithAddress | null;
    application?: Application | null;
    sponsors?: { userId: string; rank: number }[];
    ccdRef?: string | null;
  } = {}
) {
  return {
    applicant: { findFirst: vi.fn().mockResolvedValue("applicant" in over ? over.applicant : applicant()) },
    application: { findFirst: vi.fn().mockResolvedValue("application" in over ? over.application : application()), updateMany: vi.fn() },
    caseParty: { findMany: vi.fn().mockResolvedValue("sponsors" in over ? over.sponsors : TWO_SPONSORS) },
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
  it("should be true when everything is present, previously-worked is No, and there are two sponsors", () => {
    expect(isApplicationComplete(applicant(), application(), 2)).toBe(true);
  });

  it("should require employment dates only when previously-worked is Yes", () => {
    expect(isApplicationComplete(applicant(), application({ previouslyWorkedAtHmcts: true }), 2)).toBe(false);
    expect(
      isApplicationComplete(
        applicant(),
        application({ previouslyWorkedAtHmcts: true, previousEmploymentFrom: new Date(), previousEmploymentTo: new Date() }),
        2
      )
    ).toBe(true);
  });

  it("should be false when a required answer is missing", () => {
    expect(isApplicationComplete(applicant({ firstName: null }), application(), 2)).toBe(false);
  });

  it("should be false when there are fewer than two sponsor parties", () => {
    expect(isApplicationComplete(applicant(), application(), 1)).toBe(false);
    expect(isApplicationComplete(applicant(), application(), 0)).toBe(false);
  });
});

describe("commitApplicationSubmission", () => {
  it("should commit the local transaction and return the CCD sync data", async () => {
    const db = mockDb();

    const submission = await commitApplicationSubmission(db, "case-uuid");

    expect(commitWrite(db)).toHaveBeenCalledOnce();
    expect(submission).toMatchObject({ ccdRef: "999", reference: "CMS-1", firstName: "Alex", sponsorUserIds: ["s1", "s2"] });
    // No CCD calls here — those are the sync step's job.
    expect(submitEvent).not.toHaveBeenCalled();
    expect(assignCaseRole).not.toHaveBeenCalled();
  });

  it("should throw ApplicationNotReadyError (before any write) when incomplete", async () => {
    const db = mockDb({ sponsors: [] });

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
    sponsorUserIds: ["s1", "s2"]
  };

  it("should push the CCD event and a [SPONSOR] capacity grant per sponsor", async () => {
    await syncApplicationToCcd(user, submission);

    expect(submitEvent).toHaveBeenCalledWith(
      user,
      "999",
      "submitApplication",
      expect.objectContaining({ firstName: "Alex", caseReferenceShort: "CMS-1" }),
      "Application submitted"
    );
    expect(assignCaseRole).toHaveBeenCalledWith("s1", "999", "[SPONSOR]");
    expect(assignCaseRole).toHaveBeenCalledWith("s2", "999", "[SPONSOR]");
  });

  it("should raise ApplicationSyncError when the CCD sync fails", async () => {
    submitEvent.mockRejectedValueOnce(new Error("ccd down"));

    await expect(syncApplicationToCcd(user, submission)).rejects.toBeInstanceOf(ApplicationSyncError);
  });
});
