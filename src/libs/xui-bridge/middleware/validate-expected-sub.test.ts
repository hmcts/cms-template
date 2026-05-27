import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { CmsUser } from "../../oidc/session-user.js";
import { validateExpectedSub } from "./validate-expected-sub.js";

describe("validateExpectedSub", () => {
  it("should call next when expected_sub query param is absent", () => {
    const req = { query: {}, session: {}, originalUrl: "/foo", path: "/foo" } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    validateExpectedSub()(req, {} as Response, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it.each(["/login", "/logout", "/logged-out"])("should skip the check on the auth-flow path %s to avoid login loops", (path) => {
    const req = { query: { expected_sub: "u-1" }, session: {}, originalUrl: `${path}?expected_sub=u-1`, path } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;
    const redirect = vi.fn();
    const res = { redirect } as unknown as Response;

    validateExpectedSub()(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("should call next when req.user.sub matches expected_sub", () => {
    const user = { sub: "u-hr-1" } as CmsUser;
    const req = {
      query: { expected_sub: "u-hr-1" },
      session: { user },
      user,
      originalUrl: "/x?expected_sub=u-hr-1",
      path: "/x"
    } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    validateExpectedSub()(req, {} as Response, next);

    expect(next).toHaveBeenCalledOnce();
    expect(req.user).toBe(user);
  });

  it("should clear session + redirect when sub mismatches", () => {
    const user = { sub: "u-hr-1" } as CmsUser;
    const req = {
      query: { expected_sub: "u-recruiter-1" },
      session: { user },
      user,
      originalUrl: "/caseworker/case/x?expected_sub=u-recruiter-1",
      path: "/caseworker/case/x"
    } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;
    const redirect = vi.fn();
    const res = { redirect } as unknown as Response;

    validateExpectedSub()(req, res, next);

    expect(req.session.user).toBeUndefined();
    expect(req.user).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith(302, expect.stringMatching(/^\/login\?/));
    const target = redirect.mock.calls[0][1] as string;
    const params = new URLSearchParams(target.split("?")[1]);
    expect(params.get("returnTo")).toBe("/caseworker/case/x");
    expect(params.get("expected_sub")).toBe("u-recruiter-1");
  });

  it("should redirect when expected_sub is set but no session exists", () => {
    const req = {
      query: { expected_sub: "u-hr-1" },
      session: {},
      originalUrl: "/foo?expected_sub=u-hr-1&other=1",
      path: "/foo"
    } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;
    const redirect = vi.fn();
    const res = { redirect } as unknown as Response;

    validateExpectedSub()(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledTimes(1);
    const target = redirect.mock.calls[0][1] as string;
    const params = new URLSearchParams(target.split("?")[1]);
    expect(params.get("returnTo")).toBe("/foo?other=1");
    expect(params.get("expected_sub")).toBe("u-hr-1");
  });
});
