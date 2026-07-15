import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const applicant = vi.hoisted(() => ({ findUniqueOrThrow: vi.fn(), update: vi.fn() }));
const address = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./home-address.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { applicant, address };
  const req = { body, params: { caseRef: "CMS-1" }, dbTx: (fn: (d: typeof db) => unknown) => fn(db), caseId: "case-uuid" } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

const valid = { line1: "1 Test Street", town: "Testville", postcode: "SW1A 1AA" };

beforeEach(() => {
  applicant.findUniqueOrThrow.mockReset();
  applicant.update.mockReset().mockResolvedValue({});
  address.create.mockReset().mockResolvedValue({ id: "addr-1" });
  address.update.mockReset().mockResolvedValue({});
});

describe("home-address submit", () => {
  it("should create an address and link it when none exists", async () => {
    applicant.findUniqueOrThrow.mockResolvedValue({ addressId: null });
    const { req, res } = run(valid);

    await submit(req, res);

    expect(address.create).toHaveBeenCalledWith({
      data: { caseId: "case-uuid", line1: "1 Test Street", line2: undefined, town: "Testville", postcode: "SW1A 1AA" }
    });
    expect(applicant.update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { addressId: "addr-1" } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/previous-employment");
  });

  it("should update the existing address in place", async () => {
    applicant.findUniqueOrThrow.mockResolvedValue({ addressId: "addr-1" });
    const { req, res } = run(valid);

    await submit(req, res);

    expect(address.update).toHaveBeenCalledWith({ where: { id: "addr-1" }, data: expect.objectContaining({ line1: "1 Test Street" }) });
    expect(address.create).not.toHaveBeenCalled();
  });

  it("should reject an invalid postcode", async () => {
    const { req, res } = run({ line1: "1 Test Street", town: "Testville", postcode: "NOPE" });

    await submit(req, res);

    expect(address.create).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("home-address", expect.objectContaining({ errors: expect.objectContaining({ postcode: expect.any(String) }) }));
  });
});
