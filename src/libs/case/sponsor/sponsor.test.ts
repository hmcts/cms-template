import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const ccdFindMany = vi.hoisted(() => vi.fn());
const ssFindMany = vi.hoisted(() => vi.fn());
// withBypass(fn) just runs fn with a stub db exposing the queried delegates.
vi.mock("#prisma-client", () => ({
  withBypass: (fn: (db: unknown) => unknown) =>
    fn({ applicant: { findMany }, ccdCaseView: { findMany: ccdFindMany }, supportingStatement: { findMany: ssFindMany } })
}));

import { listApprovedDevelopers, listSponsoredCases, resolveSponsorNames, sponsorEndorsementStatus } from "./sponsor.js";

beforeEach(() => {
  findMany.mockReset();
  ccdFindMany.mockReset();
  ssFindMany.mockReset();
});

describe("listApprovedDevelopers", () => {
  it("should exclude the applicant themselves and candidates without a uid", async () => {
    findMany.mockResolvedValue([
      { userId: "me", firstName: "Me", lastName: "Self" },
      { userId: "dev-1", firstName: "Robin", lastName: "Sponsor" },
      { userId: null, firstName: "No", lastName: "Uid" }
    ]);

    expect(await listApprovedDevelopers("me")).toEqual([{ userId: "dev-1", firstName: "Robin", lastName: "Sponsor" }]);
  });
});

describe("listSponsoredCases", () => {
  it("should return an empty list without querying when no ccd ids are given", async () => {
    expect(await listSponsoredCases([])).toEqual([]);
    expect(ccdFindMany).not.toHaveBeenCalled();
  });

  it("should map ccd ids to cases, skip ones with no local case, carry endorsedRoles, and sort by applicant name", async () => {
    ccdFindMany.mockResolvedValue([
      {
        ccdRef: "ccd-2",
        case: {
          reference: "CMS-2",
          state: "AWAITING_SPONSOR",
          applicant: { firstName: "Sam", lastName: "Backer" },
          supportingStatements: [{ role: "[SPONSOR_1]" }]
        }
      },
      { ccdRef: "ccd-missing", case: null },
      {
        ccdRef: "ccd-3",
        case: { reference: "CMS-3", state: "AWAITING_REVIEW", applicant: { firstName: "Robin", lastName: "Sponsor" }, supportingStatements: [] }
      }
    ]);

    expect(await listSponsoredCases(["ccd-2", "ccd-missing", "ccd-3"])).toEqual([
      { reference: "CMS-3", applicantName: "Robin Sponsor", state: "AWAITING_REVIEW", ccdRef: "ccd-3", endorsedRoles: [] },
      { reference: "CMS-2", applicantName: "Sam Backer", state: "AWAITING_SPONSOR", ccdRef: "ccd-2", endorsedRoles: ["[SPONSOR_1]"] }
    ]);
  });
});

describe("sponsorEndorsementStatus", () => {
  it("should report both false when no statements exist", async () => {
    ssFindMany.mockResolvedValue([]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ sponsor1: false, sponsor2: false, both: false });
  });

  it("should report one sponsor endorsed and both false", async () => {
    ssFindMany.mockResolvedValue([{ role: "[SPONSOR_1]" }]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ sponsor1: true, sponsor2: false, both: false });
  });

  it("should report both when both sponsor roles have a statement", async () => {
    ssFindMany.mockResolvedValue([{ role: "[SPONSOR_2]" }, { role: "[SPONSOR_1]" }]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ sponsor1: true, sponsor2: true, both: true });
  });
});

describe("resolveSponsorNames", () => {
  it("should return an empty map without querying when no uids are given", async () => {
    expect(await resolveSponsorNames([null, undefined])).toEqual({});
    expect(findMany).not.toHaveBeenCalled();
  });

  it("should map each uid to a trimmed display name", async () => {
    findMany.mockResolvedValue([
      { userId: "dev-1", firstName: "Robin", lastName: "Sponsor" },
      { userId: "dev-2", firstName: "Sam", lastName: "Backer" }
    ]);

    expect(await resolveSponsorNames(["dev-1", "dev-2"])).toEqual({ "dev-1": "Robin Sponsor", "dev-2": "Sam Backer" });
  });
});
