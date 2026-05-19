import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const configMock = { get: vi.fn() };
vi.mock("config", () => ({ default: configMock }));

const { POST, productionLogoutUrl } = await import("./logout.js");

describe("productionLogoutUrl", () => {
  beforeEach(() => {
    configMock.get.mockReset();
    configMock.get.mockImplementation((key: string) => {
      if (key === "xui.baseUri") return "https://manage-case.aat.platform.hmcts.net";
      if (key === "idam.webPublicUri") return "https://idam-web-public.aat.platform.hmcts.net";
      return undefined;
    });
  });

  it("should return XUI logout URL for solicitor", () => {
    expect(productionLogoutUrl("solicitor", "tok")).toBe("https://manage-case.aat.platform.hmcts.net/auth/logout");
  });

  it("should return XUI logout URL for caseworker", () => {
    expect(productionLogoutUrl("caseworker", "tok")).toBe("https://manage-case.aat.platform.hmcts.net/auth/logout");
  });

  it("should return IDAM endSession URL with id_token_hint for citizen", () => {
    const url = productionLogoutUrl("citizen", "abc.def.");
    expect(url).toMatch(/^https:\/\/idam-web-public\.aat\.platform\.hmcts\.net\/o\/endSession\?/);
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("id_token_hint")).toBe("abc.def.");
    expect(params.get("post_logout_redirect_uri")).toBe("/auth/logged-out");
  });

  it("should return IDAM endSession URL when userType is undefined", () => {
    const url = productionLogoutUrl(undefined, "tok");
    expect(url).toMatch(/\/o\/endSession\?/);
  });
});

describe("POST /auth/logout", () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    configMock.get.mockReset();
    configMock.get.mockImplementation((key: string) => {
      if (key === "xui.baseUri") return "https://manage-case.aat.platform.hmcts.net";
      if (key === "idam.webPublicUri") return "https://idam-web-public.aat.platform.hmcts.net";
      if (key === "idam.useStub") return false;
      return undefined;
    });
  });

  it("should clear session and redirect to stub end-session when useStub is true", () => {
    configMock.get.mockImplementation((key: string) => key === "idam.useStub");
    const req = makeReq({ userType: "caseworker", idToken: "tok" });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(302, "/auth/stub-end-session");
  });

  it("should clear session and redirect to XUI logout for caseworker when useStub is false", () => {
    const req = makeReq({ userType: "caseworker", idToken: "tok" });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(302, "https://manage-case.aat.platform.hmcts.net/auth/logout");
  });

  it("should clear session and redirect to IDAM endSession for citizen when useStub is false", () => {
    const req = makeReq({ userType: "citizen", idToken: "abc.def." });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(302, expect.stringMatching(/\/o\/endSession\?.*id_token_hint=abc/));
  });

  it("should handle no signed-in user (still redirects)", () => {
    configMock.get.mockImplementation((key: string) => key === "idam.useStub");
    const req = makeReq();
    const res = makeRes();

    POST(req, res);

    expect(res.redirect).toHaveBeenCalledWith(302, "/auth/stub-end-session");
  });
});

function makeReq(user?: { userType: "citizen" | "solicitor" | "caseworker"; idToken: string }): Request {
  return { session: { user: user ? { ...user } : undefined } } as unknown as Request;
}

function makeRes() {
  return { redirect: vi.fn() } as unknown as Response & { redirect: ReturnType<typeof vi.fn> };
}
