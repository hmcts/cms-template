import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { CmsUser } from "../session-user.js";
import { setUser } from "./set-user.js";

describe("setUser", () => {
  it("should leave req.user undefined when the session has no user", () => {
    const req = { session: {} } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    setUser()(req, {} as Response, next);

    expect(req.user).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });

  it("should copy session.user onto req.user", () => {
    const user: CmsUser = {
      sub: "u-citizen-1",
      uid: "u-citizen-1",
      email: "citizen@dev.local",
      name: "Alex Citizen",
      userType: "citizen",
      idamRoles: ["citizen"],
      accessToken: "a",
      idToken: "i",
      refreshToken: "r"
    };
    const req = { session: { user } } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    setUser()(req, {} as Response, next);

    expect(req.user).toBe(user);
    expect(next).toHaveBeenCalledOnce();
  });
});
