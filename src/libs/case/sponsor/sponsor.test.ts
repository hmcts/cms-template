import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const ccdFindMany = vi.hoisted(() => vi.fn());
const ssFindMany = vi.hoisted(() => vi.fn());
const partyFindMany = vi.hoisted(() => vi.fn());
// withBypass(fn) just runs fn with a stub db exposing the queried delegates.
vi.mock("#prisma-client", () => ({
  withBypass: (fn: (db: unknown) => unknown) =>
    fn({
      applicant: { findMany },
      ccdCaseView: { findMany: ccdFindMany },
      supportingStatement: { findMany: ssFindMany },
      caseParty: { findMany: partyFindMany }
    }),
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { listApprovedDevelopers, listSponsoredCases, resolveSponsorNames, sponsorEndorsementStatus } from "./sponsor.js";

beforeEach(() => {
  findMany.mockReset();
  ccdFindMany.mockReset();
  ssFindMany.mockReset();
  partyFindMany.mockReset();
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
    expect(await listSponsoredCases("caller", [])).toEqual([]);
    expect(ccdFindMany).not.toHaveBeenCalled();
  });

  it("should map ccd ids to cases, skip ones with no local case, party-match callerHasEndorsed, and sort by applicant name", async () => {
    // Each `parties` array is already scoped to the caller's uid + SPONSOR by
    // the query's where-clause, so a non-empty supportingStatements means the
    // caller endorsed.
    ccdFindMany.mockResolvedValue([
      {
        ccdRef: "ccd-2",
        case: {
          reference: "CMS-2",
          state: "AWAITING_SPONSOR",
          applicant: { firstName: "Sam", lastName: "Backer" },
          parties: [{ supportingStatements: [{ id: "ss-1" }] }]
        }
      },
      { ccdRef: "ccd-missing", case: null },
      {
        ccdRef: "ccd-3",
        case: { reference: "CMS-3", state: "AWAITING_REVIEW", applicant: { firstName: "Robin", lastName: "Sponsor" }, parties: [{ supportingStatements: [] }] }
      }
    ]);

    expect(await listSponsoredCases("caller", ["ccd-2", "ccd-missing", "ccd-3"])).toEqual([
      { reference: "CMS-3", applicantName: "Robin Sponsor", state: "AWAITING_REVIEW", ccdRef: "ccd-3", callerHasEndorsed: false },
      { reference: "CMS-2", applicantName: "Sam Backer", state: "AWAITING_SPONSOR", ccdRef: "ccd-2", callerHasEndorsed: true }
    ]);
  });
});

describe("sponsorEndorsementStatus", () => {
  it("should report zero endorsed when no statements exist", async () => {
    partyFindMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
    ssFindMany.mockResolvedValue([]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ endorsed: 0, required: 2, all: false });
  });

  it("should report one of two endorsed", async () => {
    partyFindMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
    ssFindMany.mockResolvedValue([{ partyId: "p1" }]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ endorsed: 1, required: 2, all: false });
  });

  it("should report all when every sponsor party has a statement", async () => {
    partyFindMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
    ssFindMany.mockResolvedValue([{ partyId: "p2" }, { partyId: "p1" }]);
    expect(await sponsorEndorsementStatus("case-1")).toEqual({ endorsed: 2, required: 2, all: true });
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
