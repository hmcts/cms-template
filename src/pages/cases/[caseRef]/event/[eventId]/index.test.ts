import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { CmsUser } from "../../../../../middleware/session-user.js";
import { GET } from "./index.js";

describe("XUI inbound deep-link router", () => {
  it("should redirect ext:reviewApplication to the caseworker review page", () => {
    const handler = GET[GET.length - 1];
    const req = makeReq("CMS-1", "ext:reviewApplication", "caseworker");
    const res = makeRes();

    handler(req, res, vi.fn());

    expect(res.redirect).toHaveBeenCalledWith(302, "/caseworker/case/CMS-1/review-application");
  });

  it("should redirect ext:viewCase to the user type's case view (solicitor)", () => {
    const handler = GET[GET.length - 1];
    const req = makeReq("CMS-1", "ext:viewCase", "solicitor");
    const res = makeRes();

    handler(req, res, vi.fn());

    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor/case/CMS-1");
  });

  it("should redirect ext:viewCase to caseworker case view when user is caseworker", () => {
    const handler = GET[GET.length - 1];
    const req = makeReq("CMS-1", "ext:viewCase", "caseworker");
    const res = makeRes();

    handler(req, res, vi.fn());

    expect(res.redirect).toHaveBeenCalledWith(302, "/caseworker/case/CMS-1");
  });

  it("should 404 + render unknown-event for unrecognised event ids", () => {
    const handler = GET[GET.length - 1];
    const req = makeReq("CMS-1", "ext:goesNowhere", "caseworker");
    const res = makeRes();

    handler(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/unknown-event", expect.objectContaining({ eventId: "ext:goesNowhere" }));
  });
});

function makeReq(caseRef: string, eventId: string, userType: CmsUser["userType"]): Request {
  return {
    params: { caseRef, eventId },
    user: { userType } as CmsUser
  } as unknown as Request;
}

function makeRes() {
  const res = {
    redirect: vi.fn(),
    status: vi.fn(),
    render: vi.fn()
  };
  res.status.mockReturnValue(res);
  return res as unknown as Response & typeof res;
}
