import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CmsUser } from "#oidc";
import { CcdClientError, createCase, submitEvent } from "./ccd.js";

vi.mock("#s2s", () => ({ getS2sToken: vi.fn(async () => "s2s-token-abc") }));

const USER: CmsUser = {
  sub: "user-123",
  uid: "user-123",
  email: "alex@example.com",
  name: "Alex Citizen",
  userType: "citizen",
  idamRoles: ["citizen"],
  accessToken: "user-bearer-token",
  idToken: "id",
  refreshToken: "refresh"
};

function mockFetchOnce(status: number, body: unknown, contentType = "application/json"): void {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: new Headers({ "content-type": contentType }),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    json: async () => body
  });
}

describe("createCase", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should run the two-phase token+content flow and return id + reference", async () => {
    mockFetchOnce(200, { token: "event-token-xyz" });
    mockFetchOnce(200, { id: "ccd-id-456", reference: "1234567890123456" });

    const result = await createCase(USER, { firstName: "Alex", lastName: "Citizen" });

    expect(result).toEqual({ ccdId: "ccd-id-456", caseRef: "1234567890123456" });
    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toMatch(/\/case-types\/CMS\/event-triggers\/ext:createCase$/);
    expect(calls[1][0]).toMatch(/\/case-types\/CMS\/cases$/);
    expect(calls[1][1].method).toBe("POST");

    const submitBody = JSON.parse(calls[1][1].body);
    expect(submitBody.data).toEqual({ firstName: "Alex", lastName: "Citizen" });
    expect(submitBody.event.id).toBe("ext:createCase");
    expect(submitBody.event_token).toBe("event-token-xyz");
  });

  it("should attach both auth headers + CCD experimental + Accept", async () => {
    mockFetchOnce(200, { token: "t" });
    mockFetchOnce(200, { id: "c", reference: "r" });

    await createCase(USER, {});

    const headers = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].headers;
    expect(headers.Authorization).toBe("Bearer user-bearer-token");
    expect(headers.ServiceAuthorization).toBe("Bearer s2s-token-abc");
    expect(headers.experimental).toBe("true");
    expect(headers.Accept).toBe("application/vnd.uk.gov.hmcts.ccd-data-store-api.create-case.v2+json;charset=UTF-8");
  });

  it("should throw CcdClientError on non-2xx", async () => {
    mockFetchOnce(500, "internal server error", "text/plain");

    await expect(createCase(USER, {})).rejects.toBeInstanceOf(CcdClientError);
  });

  it("should fall back to id when reference is absent", async () => {
    mockFetchOnce(200, { token: "t" });
    mockFetchOnce(200, { id: "ccd-789" });

    const result = await createCase(USER, {});

    expect(result.caseRef).toBe("ccd-789");
  });
});

describe("submitEvent", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should two-phase against /cases/{id}/event-triggers/{eventId} and /cases/{id}/events", async () => {
    mockFetchOnce(200, { token: "token-submit" });
    mockFetchOnce(200, { id: "ccd-1", state: "AwaitingSponsor" });

    await submitEvent(USER, "ccd-1", "submitApplication", { dateSubmitted: "2026-05-27" });

    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][0]).toMatch(/\/cases\/ccd-1\/event-triggers\/submitApplication$/);
    expect(calls[1][0]).toMatch(/\/cases\/ccd-1\/events$/);
    expect(JSON.parse(calls[1][1].body).event.id).toBe("submitApplication");
  });
});
