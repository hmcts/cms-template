import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const ccdFindMany = vi.hoisted(() => vi.fn());
// withBypass(fn) just runs fn with a stub db exposing the queried delegates.
vi.mock("#prisma-client", () => ({
  withBypass: (fn: (db: unknown) => unknown) => fn({ applicant: { findMany }, ccdCaseView: { findMany: ccdFindMany } })
}));

import { listApprovedDevelopers, listSponsoredCases, resolveSponsorNames } from "./sponsor.js";

beforeEach(() => {
  findMany.mockReset();
  ccdFindMany.mockReset();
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

  it("should map ccd ids to cases, skip ones with no local case, and sort by applicant name", async () => {
    ccdFindMany.mockResolvedValue([
      { case: { reference: "CMS-2", state: "AWAITING_SPONSOR", applicant: { firstName: "Sam", lastName: "Backer" } } },
      { case: null },
      { case: { reference: "CMS-3", state: "AWAITING_REVIEW", applicant: { firstName: "Robin", lastName: "Sponsor" } } }
    ]);

    expect(await listSponsoredCases(["ccd-2", "ccd-missing", "ccd-3"])).toEqual([
      { reference: "CMS-3", applicantName: "Robin Sponsor", state: "AWAITING_REVIEW" },
      { reference: "CMS-2", applicantName: "Sam Backer", state: "AWAITING_SPONSOR" }
    ]);
    expect(ccdFindMany).toHaveBeenCalledWith({
      where: { ccdRef: { in: ["ccd-2", "ccd-missing", "ccd-3"] } },
      select: { case: { select: { reference: true, state: true, applicant: { select: { firstName: true, lastName: true } } } } }
    });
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
