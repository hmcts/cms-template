import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireCaseState } from "./require-case-state.js";

describe("requireCaseState", () => {
  it("should call next with an error when req.db is undefined", async () => {
    const req = { params: { caseRef: "CMS-1" }, db: undefined } as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireCaseState("DRAFT")(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    const err = (next as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as Error;
    expect(err.message).toMatch(/prismaClient/);
  });

  it("should 404 when the case is not found", async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const req = makeReq("CMS-1", findUnique);
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireCaseState("DRAFT")(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  it("should 409 + render case-state-locked when state is not allowed", async () => {
    const findUnique = vi.fn().mockResolvedValue({ state: "AWAITING_SPONSOR" });
    const req = makeReq("CMS-1", findUnique);
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireCaseState("DRAFT")(req, res, next);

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

  it("should call next when the case is in an allowed state", async () => {
    const findUnique = vi.fn().mockResolvedValue({ state: "DRAFT" });
    const req = makeReq("CMS-1", findUnique);
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireCaseState("DRAFT", "AWAITING_SPONSOR")(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should set req.caseRef and req.caseState so downstream handlers don't re-query", async () => {
    const findUnique = vi.fn().mockResolvedValue({ state: "DRAFT", reference: "CMS-1" });
    const req = makeReq("CMS-1", findUnique);
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;

    await requireCaseState("DRAFT")(req, res, next);

    expect(req.caseRef).toBe("CMS-1");
    expect(req.caseState).toBe("DRAFT");
  });
});

function makeReq(caseRef: string, findUnique: ReturnType<typeof vi.fn>): Request {
  return {
    params: { caseRef },
    db: { case: { findUnique } }
  } as unknown as Request;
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
