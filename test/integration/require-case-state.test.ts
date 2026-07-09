import type { NextFunction, Request, Response } from "express";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaClient, requireCaseState } from "#prisma-client";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";
const admin = new pg.Pool({ connectionString: DB_URL });

const CASE_ID = "33333333-3333-3333-3333-333333333333";
const CASE_REF = "CASE-RCS-1";
const USER_UID = "33333333-3333-3333-3333-3333333333aa";

beforeAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE_ID]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE_ID]);
  await admin.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, $2, 'DRAFT', 0)", [CASE_ID, CASE_REF]);
});

afterAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE_ID]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE_ID]);
  await admin.end();
});

beforeEach(async () => {
  await admin.query("UPDATE case_data SET state = 'DRAFT' WHERE id = $1", [CASE_ID]);
});

// prismaClient() resolves the case from real Postgres and stashes caseState on
// req; requireCaseState() then gates on it. This exercises the DB-read half
// (prismaClient) and the state-gate half (requireCaseState) together.
async function resolveAndGuard(caseRef: string, ...allowed: Parameters<typeof requireCaseState>) {
  const req = { params: { caseRef }, session: { user: { uid: USER_UID, userType: "citizen" } } } as unknown as Request;
  const res = makeRes();
  const next = vi.fn() as unknown as NextFunction;

  // prismaClient calls next() synchronously once the case is resolved.
  await prismaClient()(req, res, vi.fn() as unknown as NextFunction);
  requireCaseState(...allowed)(req, res, next);
  return { res, next };
}

describe("prismaClient + requireCaseState against a real Postgres", () => {
  it("should resolve the case and call next when it is in an allowed state", async () => {
    const { res, next } = await resolveAndGuard(CASE_REF, "DRAFT");

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should 409 + render when the case is not in an allowed state", async () => {
    await admin.query("UPDATE case_data SET state = 'AWAITING_SPONSOR' WHERE id = $1", [CASE_ID]);

    const { res, next } = await resolveAndGuard(CASE_REF, "DRAFT");

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.render).toHaveBeenCalledWith("_errors/case-state-locked", expect.any(Object));
    expect(next).not.toHaveBeenCalled();
  });

  it("should 404 when the case reference does not exist", async () => {
    const { res, next } = await resolveAndGuard("DOES-NOT-EXIST", "DRAFT");

    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });
});

function makeRes() {
  const res = {
    status: vi.fn(),
    render: vi.fn(),
    end: vi.fn()
  };
  res.status.mockReturnValue(res);
  return res as unknown as Response & typeof res;
}
