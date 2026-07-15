import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadApplicant = vi.hoisted(() => vi.fn());
const loadApplication = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ loadApplicant, loadApplication, SPONSOR: "[SPONSOR]" }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET } from "./review.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: { caseRef: "CMS-1" }, dbTx: (fn: (db: unknown) => unknown) => fn({}) } as unknown as Request;
  const res = { render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadApplicant.mockReset();
  loadApplication.mockReset();
});

describe("sponsor review", () => {
  it("should render only the fields the masked read returns, without re-filtering in TS", async () => {
    // gate 3 masks dob/email/address to null for a sponsor; the handler must
    // render whatever it gets — proving the redaction is the database's job.
    loadApplicant.mockResolvedValue({ firstName: "Alex", lastName: "Applicant", dateOfBirth: null, email: null, address: null });
    loadApplication.mockResolvedValue({ experience: "Ten years of TypeScript.", previousEmploymentFrom: null });
    const { req, res } = run();

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("review", expect.objectContaining({ applicantName: "Alex Applicant", experience: "Ten years of TypeScript." }));
  });

  it("should render empty strings when the masked read returns nulls", async () => {
    loadApplicant.mockResolvedValue(null);
    loadApplication.mockResolvedValue(null);
    const { req, res } = run();

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("review", expect.objectContaining({ applicantName: "", experience: "" }));
  });
});
