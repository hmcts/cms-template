import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadApplicant } from "./applicant-service.js";

const findFirst = vi.hoisted(() => vi.fn());

function mockDb() {
  return { applicant: { findFirst } } as never;
}

beforeEach(() => findFirst.mockReset());

describe("loadApplicant", () => {
  it("should load the applicant with its address relation included", async () => {
    const applicant = { firstName: "Alex", lastName: "Citizen", address: { line1: "1 St", town: "Town", postcode: "SW1A 1AA" } };
    findFirst.mockResolvedValue(applicant);

    const result = await loadApplicant(mockDb());

    expect(findFirst).toHaveBeenCalledWith({ include: { address: true } });
    expect(result).toEqual(applicant);
  });

  it("should return null when the case has no applicant row (RLS-scoped, none visible)", async () => {
    findFirst.mockResolvedValue(null);

    expect(await loadApplicant(mockDb())).toBeNull();
  });
});
