import type { Request } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshAllCaseRoles, refreshCaseRoles } from "./refresh-roles.js";

const resolveMock = vi.hoisted(() => vi.fn());
vi.mock("./role-resolver.js", () => ({ resolveRolesForCase: resolveMock }));

function makeReq(sessionExtras: Record<string, unknown> = {}): Request {
  const session = {
    user: { sub: "user-1@dev.local", uid: "user-1", accessToken: "bearer-x" },
    save: vi.fn((cb: (err?: Error) => void) => cb()),
    ...sessionExtras
  };
  return { session } as unknown as Request;
}

beforeEach(() => {
  resolveMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("refreshAllCaseRoles", () => {
  it("should populate session.caseRoles with all the user's live assignments", async () => {
    resolveMock.mockResolvedValue({ "case-1": ["[CREATOR]"], "case-2": ["[SPONSOR_1]"] });
    const req = makeReq();

    await refreshAllCaseRoles(req);

    expect(resolveMock).toHaveBeenCalledWith("bearer-x", "user-1");
    expect(req.session.caseRoles).toEqual({ "case-1": ["[CREATOR]"], "case-2": ["[SPONSOR_1]"] });
  });

  it("should await session.save before resolving", async () => {
    resolveMock.mockResolvedValue({});
    const saveSpy = vi.fn((cb: (err?: Error) => void) => cb());
    const req = makeReq({ save: saveSpy });

    await refreshAllCaseRoles(req);

    expect(saveSpy).toHaveBeenCalled();
  });

  it("should no-op when no user is on the session", async () => {
    const req = makeReq({ user: undefined });

    await refreshAllCaseRoles(req);

    expect(resolveMock).not.toHaveBeenCalled();
  });
});

describe("refreshCaseRoles", () => {
  it("should fetch roles for one case and merge into the existing cache", async () => {
    resolveMock.mockResolvedValue(["[CREATOR]"]);
    const req = makeReq({ caseRoles: { "case-other": ["[SPONSOR_2]"] } });

    await refreshCaseRoles(req, "case-new");

    expect(resolveMock).toHaveBeenCalledWith("bearer-x", "user-1", "case-new");
    expect(req.session.caseRoles).toEqual({
      "case-other": ["[SPONSOR_2]"],
      "case-new": ["[CREATOR]"]
    });
  });

  it("should overwrite a stale entry for the same case", async () => {
    resolveMock.mockResolvedValue(["[CREATOR]", "[SPONSOR_1]"]);
    const req = makeReq({ caseRoles: { "case-1": ["[CREATOR]"] } });

    await refreshCaseRoles(req, "case-1");

    expect(req.session.caseRoles["case-1"]).toEqual(["[CREATOR]", "[SPONSOR_1]"]);
  });

  it("should no-op when no user is on the session", async () => {
    const req = makeReq({ user: undefined });

    await refreshCaseRoles(req, "case-new");

    expect(resolveMock).not.toHaveBeenCalled();
  });
});
