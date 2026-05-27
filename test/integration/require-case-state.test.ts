import type { NextFunction, Request, Response } from "express";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { withCase } from "../../src/libs/prisma-client/db-client.js";
import { requireCaseState } from "../../src/middleware/require-case-state.js";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";
const admin = new pg.Pool({ connectionString: DB_URL });

const CASE_ID = "33333333-3333-3333-3333-333333333333";
const CASE_REF = "CASE-RCS-1";
const USER_SUB = "u-hr-1";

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

describe("requireCaseState against a real Postgres", () => {
  it("should call next when case is in an allowed state", async () => {
    const next = vi.fn() as unknown as NextFunction;
    const res = makeRes();

    await withCase({ id: USER_SUB, roles: ["CREATOR"] }, CASE_ID, async (db) => {
      const req = { db, params: { caseRef: CASE_REF } } as unknown as Request;
      await requireCaseState("DRAFT")(req, res, next);
    });

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should 409 + render when case is not in allowed state", async () => {
    await admin.query("UPDATE case_data SET state = 'AWAITING_SPONSOR' WHERE id = $1", [CASE_ID]);
    const next = vi.fn() as unknown as NextFunction;
    const res = makeRes();

    await withCase({ id: USER_SUB, roles: ["CREATOR"] }, CASE_ID, async (db) => {
      const req = { db, params: { caseRef: CASE_REF } } as unknown as Request;
      await requireCaseState("DRAFT")(req, res, next);
    });

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.render).toHaveBeenCalledWith("_errors/case-state-locked", expect.any(Object));
    expect(next).not.toHaveBeenCalled();
  });

  it("should 404 when case reference does not exist", async () => {
    const next = vi.fn() as unknown as NextFunction;
    const res = makeRes();

    await withCase({ id: USER_SUB, roles: ["CREATOR"] }, CASE_ID, async (db) => {
      const req = { db, params: { caseRef: "DOES-NOT-EXIST" } } as unknown as Request;
      await requireCaseState("DRAFT")(req, res, next);
    });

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
