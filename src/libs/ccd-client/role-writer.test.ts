import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assignCaseRole } from "./role-writer.js";

vi.mock("#s2s", () => ({ getS2sToken: vi.fn(async () => "s2s-token") }));
vi.mock("#oidc", () => ({ getSystemUserToken: vi.fn(async () => "system-user-token") }));

// First fetch is /userinfo (assignerId lookup); second is the RAS POST.
function mockUserinfoThenRas(): void {
  const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({ uid: "11111111-1111-1111-1111-111111111111", email: "cms-template-system@hmcts.net" })
  });
  fetchMock.mockResolvedValueOnce({
    ok: true,
    status: 201,
    statusText: "Created",
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => "{}",
    json: async () => ({})
  });
}

describe("assignCaseRole", () => {
  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn());
    // Module state — drop any cachedSystemUserId so each test exercises the
    // userinfo lookup.
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should POST a role-request to RAS with the expected payload", async () => {
    mockUserinfoThenRas();
    const { assignCaseRole: fresh } = await import("./role-writer.js");

    await fresh("sponsor-sub", "case-1", "[SPONSOR_1]");

    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][0]).toMatch(/\/userinfo$/);
    const [url, init] = calls[1];
    expect(url).toMatch(/\/am\/role-assignments$/);
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);

    expect(body.roleRequest.assignerId).toBe("11111111-1111-1111-1111-111111111111");
    expect(body.roleRequest.process).toBe("cms-template");
    expect(body.roleRequest.replaceExisting).toBe(false);
    expect(typeof body.roleRequest.reference).toBe("string");

    expect(body.requestedRoles).toHaveLength(1);
    const role = body.requestedRoles[0];
    expect(role.actorIdType).toBe("IDAM");
    expect(role.actorId).toBe("sponsor-sub");
    expect(role.roleType).toBe("CASE");
    expect(role.roleName).toBe("[SPONSOR_1]");
    expect(role.grantType).toBe("SPECIFIC");
    expect(role.attributes).toEqual({ caseId: "case-1", jurisdiction: "DTSSE", caseType: "CMS" });
  });

  it("should use the system-user token as the Authorization bearer", async () => {
    mockUserinfoThenRas();
    const { assignCaseRole: fresh } = await import("./role-writer.js");

    await fresh("a", "b", "[CREATOR]");

    const headers = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].headers;
    expect(headers.Authorization).toBe("Bearer system-user-token");
    expect(headers.ServiceAuthorization).toBe("Bearer s2s-token");
  });
});
