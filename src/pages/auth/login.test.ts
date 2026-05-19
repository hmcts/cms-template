import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { GET, isSafeReturnTo, POST } from "./login.js";

describe("isSafeReturnTo", () => {
  it("should accept local paths", () => {
    expect(isSafeReturnTo("/foo")).toBe(true);
    expect(isSafeReturnTo("/foo?bar=baz")).toBe(true);
    expect(isSafeReturnTo("/foo/bar")).toBe(true);
  });

  it("should reject protocol-relative URLs", () => {
    expect(isSafeReturnTo("//evil.com")).toBe(false);
  });

  it("should reject absolute URLs", () => {
    expect(isSafeReturnTo("https://evil.com")).toBe(false);
    expect(isSafeReturnTo("http://example.com/foo")).toBe(false);
  });

  it("should reject empty / undefined values", () => {
    expect(isSafeReturnTo(undefined)).toBe(false);
    expect(isSafeReturnTo("")).toBe(false);
  });

  it("should reject backslash escapes", () => {
    expect(isSafeReturnTo("/\\evil.com")).toBe(false);
  });
});

describe("GET /auth/login", () => {
  it("should render all stub users when no expected_sub", () => {
    const req = { query: {} } as unknown as Request;
    const render = vi.fn();
    const res = { render } as unknown as Response;

    GET(req, res);

    expect(render).toHaveBeenCalledWith("auth/login", expect.objectContaining({ users: expect.any(Array), returnTo: "", expectedSub: "" }));
    const payload = render.mock.calls[0][1] as { users: unknown[] };
    expect(payload.users.length).toBe(3);
  });

  it("should filter to the matching stub user when expected_sub is set", () => {
    const req = { query: { expected_sub: "u-hr-1" } } as unknown as Request;
    const render = vi.fn();
    const res = { render } as unknown as Response;

    GET(req, res);

    const payload = render.mock.calls[0][1] as { users: { sub: string }[] };
    expect(payload.users.map((u) => u.sub)).toEqual(["u-hr-1"]);
  });

  it("should render an empty user list when expected_sub matches nothing", () => {
    const req = { query: { expected_sub: "u-nobody" } } as unknown as Request;
    const render = vi.fn();
    const res = { render } as unknown as Response;

    GET(req, res);

    const payload = render.mock.calls[0][1] as { users: unknown[] };
    expect(payload.users).toEqual([]);
  });
});

describe("POST /auth/login", () => {
  it("should set session.user and redirect to returnTo when safe", () => {
    const req = makeReq({ email: "citizen@dev.local", returnTo: "/foo" });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user?.sub).toBe("u-citizen-1");
    expect(res.redirect).toHaveBeenCalledWith(302, "/foo");
  });

  it("should redirect to citizen holding page when returnTo missing", () => {
    const req = makeReq({ email: "citizen@dev.local" });
    const res = makeRes();

    POST(req, res);

    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/start");
  });

  it("should redirect to solicitor holding page for solicitor login", () => {
    const req = makeReq({ email: "recruiter@dev.local" });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user?.userType).toBe("solicitor");
    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor");
  });

  it("should redirect to caseworker holding page for caseworker login", () => {
    const req = makeReq({ email: "hr@dev.local" });
    const res = makeRes();

    POST(req, res);

    expect(req.session.user?.userType).toBe("caseworker");
    expect(res.redirect).toHaveBeenCalledWith(302, "/caseworker");
  });

  it("should ignore protocol-relative returnTo and fall back to holding page", () => {
    const req = makeReq({ email: "citizen@dev.local", returnTo: "//evil.com" });
    const res = makeRes();

    POST(req, res);

    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/start");
  });

  it("should 400 when email is missing", () => {
    const req = makeReq({});
    const res = makeRes();

    POST(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("should 400 when email is not a known stub user", () => {
    const req = makeReq({ email: "ghost@dev.local" });
    const res = makeRes();

    POST(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});

function makeReq(body: Record<string, string>): Request & { session: { user?: unknown } } {
  return { body, session: {} } as unknown as Request & { session: { user?: unknown } };
}

function makeRes() {
  const res = {
    status: vi.fn(),
    redirect: vi.fn(),
    send: vi.fn()
  };
  res.status.mockReturnValue(res);
  return res as unknown as Response & typeof res;
}
