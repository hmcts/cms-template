import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { scopedDb } from "./prisma-client.js";

describe("scopedDb", () => {
  it("should return db + caseId when prismaClient() has populated them", () => {
    const db = {} as never;
    const req = { db, caseId: "case-uuid" } as unknown as Request;

    expect(scopedDb(req)).toEqual({ db, caseId: "case-uuid" });
  });

  it("should throw when db is missing (mounted on a non-:caseRef route)", () => {
    const req = { caseId: "case-uuid" } as unknown as Request;
    expect(() => scopedDb(req)).toThrow(/prismaClient/);
  });

  it("should throw when caseId is missing", () => {
    const req = { db: {} } as unknown as Request;
    expect(() => scopedDb(req)).toThrow(/prismaClient/);
  });
});
