import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveRolesForCase } from "./role-resolver.js";

vi.mock("#s2s", () => ({ getS2sToken: vi.fn(async () => "s2s-token") }));

const RAS_RESPONSE = {
  roleAssignmentResponse: [
    { roleName: "[CREATOR]", status: "LIVE", attributes: { caseId: "case-1" } },
    { roleName: "[SPONSOR_1]", status: "LIVE", attributes: { caseId: "case-2" } },
    { roleName: "[CREATOR]", status: "EXPIRED", attributes: { caseId: "case-3" } },
    { roleName: "[SPONSOR_2]", status: "LIVE", attributes: { caseId: "case-1" } }
  ]
};

function mockRasResponse(body: unknown): void {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok: true,
    status: 200,
    statusText: "OK",
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => JSON.stringify(body),
    json: async () => body
  });
}

describe("resolveRolesForCase", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should query RAS without a caseId filter and return roles indexed by caseId", async () => {
    mockRasResponse(RAS_RESPONSE);

    const result = await resolveRolesForCase("bearer-token", "user-1");

    expect(result).toEqual({
      "case-1": ["[CREATOR]", "[SPONSOR_2]"],
      "case-2": ["[SPONSOR_1]"]
    });

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toMatch(/\/am\/role-assignments\/query$/);
    const body = JSON.parse(init.body);
    expect(body.actorId).toEqual(["user-1"]);
    expect(body.roleType).toEqual(["CASE"]);
    expect(body.attributes).toBeUndefined();
  });

  it("should query with a caseId filter and return only that case's roles", async () => {
    mockRasResponse(RAS_RESPONSE);

    const result = await resolveRolesForCase("bearer-token", "user-1", "case-1");

    expect(result).toEqual(["[CREATOR]", "[SPONSOR_2]"]);

    const [, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body).attributes).toEqual({ caseId: ["case-1"] });
  });

  it("should drop assignments whose status is not LIVE", async () => {
    mockRasResponse(RAS_RESPONSE);

    const result = await resolveRolesForCase("bearer-token", "user-1");

    expect(result["case-3"]).toBeUndefined();
  });

  it("should attach both auth headers", async () => {
    mockRasResponse({ roleAssignmentResponse: [] });

    await resolveRolesForCase("bearer-abc", "user-x");

    const headers = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer bearer-abc");
    expect(headers.ServiceAuthorization).toBe("Bearer s2s-token");
  });

  it("should return an empty object/array when RAS returns no assignments", async () => {
    mockRasResponse({ roleAssignmentResponse: [] });

    expect(await resolveRolesForCase("t", "u")).toEqual({});
  });
});
