import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assignCaseRole } from "./role-writer.js";

vi.mock("#s2s", () => ({ getS2sToken: vi.fn(async () => "s2s-token") }));
vi.mock("#oidc", () => ({ getSystemUserToken: vi.fn(async () => "system-user-token") }));

function mockRasResponse(status = 201): void {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok: status < 300,
    status,
    statusText: "Created",
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => "{}",
    json: async () => ({})
  });
}

describe("assignCaseRole", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should POST a role-request to RAS with the expected payload", async () => {
    mockRasResponse();

    await assignCaseRole("sponsor-sub", "case-1", "[SPONSOR_1]");

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toMatch(/\/am\/role-assignments$/);
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);

    expect(body.roleRequest.assignerId).toBe("cms-template-system@hmcts.net");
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
    mockRasResponse();

    await assignCaseRole("a", "b", "[CREATOR]");

    const headers = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer system-user-token");
    expect(headers.ServiceAuthorization).toBe("Bearer s2s-token");
  });
});
