import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
// withBypass(fn) just runs fn with a stub db exposing applicant.findMany.
vi.mock("#prisma-client", () => ({ withBypass: (fn: (db: unknown) => unknown) => fn({ applicant: { findMany } }) }));

import { listApprovedDevelopers, resolveSponsorNames } from "./sponsor.js";

beforeEach(() => findMany.mockReset());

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
