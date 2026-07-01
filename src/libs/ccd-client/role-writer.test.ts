import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assignCaseRole } from "./role-writer.js";

vi.mock("#s2s", () => ({ getS2sToken: vi.fn(async () => "s2s-token") }));
vi.mock("#oidc", () => ({ getSystemUserToken: vi.fn(async () => "system-user-token") }));

function mockCcdResponse(status = 201): void {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    statusText: "Created",
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => "{}",
    json: async () => ({ status: "Case-User-Role assignments created successfully" })
  });
}

describe("assignCaseRole", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should POST /case-users with the case_users payload", async () => {
    mockCcdResponse();

    await assignCaseRole("sponsor-sub", "1779800000000001", "[SPONSOR_1]");

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toMatch(/\/case-users$/);
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);
    expect(body).toEqual({
      case_users: [{ case_id: "1779800000000001", user_id: "sponsor-sub", case_role: "[SPONSOR_1]" }]
    });
  });

  it("should authenticate as the system user with an S2S token", async () => {
    mockCcdResponse();

    await assignCaseRole("a", "b", "[SPONSOR_2]");

    const headers = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer system-user-token");
    expect(headers.ServiceAuthorization).toBe("Bearer s2s-token");
  });

  it("should throw CcdClientError on a non-2xx response", async () => {
    mockCcdResponse(403);
    const { CcdClientError } = await import("./http.js");

    await expect(assignCaseRole("a", "b", "[SPONSOR_1]")).rejects.toBeInstanceOf(CcdClientError);
  });
});
