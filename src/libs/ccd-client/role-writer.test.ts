import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
const release = vi.fn();
const connect = vi.fn(async () => ({ query, release }));
class Pool {
  connect = connect;
}

vi.mock("pg", () => ({ default: { Pool } }));

describe("assignCaseRole", () => {
  beforeEach(async () => {
    query.mockReset();
    release.mockReset();
    connect.mockClear();
    vi.resetModules();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("inserts a role_assignment row and bumps actor_cache_control etag when no duplicate", async () => {
    // BEGIN, SELECT-existing, INSERT, UPSERT-etag, COMMIT
    query.mockResolvedValueOnce({}).mockResolvedValueOnce({ rowCount: 0 }).mockResolvedValueOnce({}).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    const { assignCaseRole } = await import("./role-writer.js");

    await assignCaseRole("sponsor-sub", "1779800000000001", "[SPONSOR_1]");

    expect(query.mock.calls[0][0]).toBe("BEGIN");
    expect(query.mock.calls[1][0]).toMatch(/SELECT 1 FROM role_assignment/);
    expect(query.mock.calls[1][1]).toEqual(["sponsor-sub", "[SPONSOR_1]", "1779800000000001"]);
    expect(query.mock.calls[2][0]).toMatch(/INSERT INTO role_assignment/);
    expect(query.mock.calls[2][1][0]).toBe("sponsor-sub");
    expect(query.mock.calls[2][1][1]).toBe("[SPONSOR_1]");
    const attrs = JSON.parse(query.mock.calls[2][1][2]);
    expect(attrs).toEqual({ caseId: "1779800000000001", caseType: "CMS", jurisdiction: "DTSSE", substantive: "N" });
    expect(query.mock.calls[3][0]).toMatch(/INSERT INTO actor_cache_control/);
    expect(query.mock.calls[3][1]).toEqual(["sponsor-sub"]);
    expect(query.mock.calls[4][0]).toBe("COMMIT");
    expect(release).toHaveBeenCalled();
  });

  it("skips the INSERT when an existing assignment exists, but still bumps etag", async () => {
    query.mockResolvedValueOnce({}).mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({}).mockResolvedValueOnce({});
    const { assignCaseRole } = await import("./role-writer.js");

    await assignCaseRole("a", "1779800000000002", "[CREATOR]");

    expect(query.mock.calls.map((c) => c[0])).toEqual([
      "BEGIN",
      expect.stringMatching(/SELECT 1 FROM role_assignment/),
      expect.stringMatching(/INSERT INTO actor_cache_control/),
      "COMMIT"
    ]);
  });

  it("rolls back on error and rethrows", async () => {
    const err = new Error("boom");
    query.mockResolvedValueOnce({}).mockRejectedValueOnce(err).mockResolvedValueOnce({});
    const { assignCaseRole } = await import("./role-writer.js");

    await expect(assignCaseRole("a", "b", "[CREATOR]")).rejects.toBe(err);
    expect(query.mock.calls.at(-1)?.[0]).toBe("ROLLBACK");
    expect(release).toHaveBeenCalled();
  });
});
