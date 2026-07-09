import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireCaseState } from "./require-case-state.js";

describe("requireCaseState", () => {
  it("should 404 when the case was not resolved (caseState unset)", () => {
    const req = { params: { caseRef: "CMS-1" } } as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    requireCaseState("DRAFT")(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  it("should 409 + render case-state-locked when state is not allowed", () => {
    const req = makeReq("AWAITING_SPONSOR");
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    requireCaseState("DRAFT")(req, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.render).toHaveBeenCalledWith(
      "_errors/case-state-locked",
      expect.objectContaining({
        en: expect.objectContaining({ currentState: "AWAITING_SPONSOR", requiredStates: "DRAFT" }),
        cy: expect.objectContaining({ currentState: "AWAITING_SPONSOR" })
      })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("should call next when the case is in an allowed state", () => {
    const req = makeReq("DRAFT");
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    requireCaseState("DRAFT", "AWAITING_SPONSOR")(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});

// caseState is set on req by prismaClient() upstream.
function makeReq(caseState: string): Request {
  return { params: { caseRef: "CMS-1" }, caseState } as unknown as Request;
}

function makeRes() {
  const res = {
    status: vi.fn(),
    render: vi.fn(),
    end: vi.fn()
  };
  res.status.mockReturnValue(res);
  return res as unknown as Response & typeof res;
}
