import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listApprovedDevelopers = vi.hoisted(() => vi.fn());
const loadSponsorParties = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({
  listApprovedDevelopers,
  loadSponsorParties,
  sponsorByRank: (parties: { userId: string; rank: number }[], rank: number) => parties.find((p) => p.rank === rank)?.userId
}));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./details.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

// A fully valid body for a developer who previously worked at HMCTS.
function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    firstName: "Ada",
    lastName: "Lovelace",
    "dob-day": "1",
    "dob-month": "1",
    "dob-year": "1990",
    line1: "1 High Street",
    town: "London",
    postcode: "SW1A 1AA",
    previouslyWorked: "yes",
    "from-month": "1",
    "from-year": "2018",
    "to-month": "1",
    "to-year": "2020",
    experience: "Ten years of backend development across the public sector.",
    firmName: "Lovelace & Co",
    sraNumber: "123456",
    sponsor1: "dev-1",
    sponsor2: "dev-2",
    ...overrides
  };
}

interface Db {
  $queryRaw: ReturnType<typeof vi.fn>;
  applicant: { update: ReturnType<typeof vi.fn>; findUniqueOrThrow: ReturnType<typeof vi.fn> };
  address: { update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  application: { update: ReturnType<typeof vi.fn> };
  caseParty: { deleteMany: ReturnType<typeof vi.fn>; upsert: ReturnType<typeof vi.fn> };
}

function makeDb(): Db {
  return {
    $queryRaw: vi.fn().mockResolvedValue([{ state: "DRAFT" }]),
    applicant: { update: vi.fn(), findUniqueOrThrow: vi.fn().mockResolvedValue({ addressId: null }) },
    address: { update: vi.fn(), create: vi.fn().mockResolvedValue({ id: "addr-1" }) },
    application: { update: vi.fn() },
    caseParty: { deleteMany: vi.fn(), upsert: vi.fn() }
  };
}

function run(body: Record<string, unknown>, db: Db) {
  const req = {
    params: { caseRef: "CMS-1" },
    body,
    user: { uid: "sol-1" },
    caseId: "case-uuid",
    dbTx: (fn: (db: Db) => unknown) => fn(db)
  } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  listApprovedDevelopers.mockReset().mockResolvedValue([
    { userId: "dev-1", firstName: "Grace", lastName: "Hopper" },
    { userId: "dev-2", firstName: "Alan", lastName: "Turing" }
  ]);
  loadSponsorParties.mockReset().mockResolvedValue([]);
});

describe("solicitor details submit", () => {
  it("should persist the full draft and redirect to check-answers on a valid submission", async () => {
    const db = makeDb();
    const { req, res } = run(validBody(), db);

    await submit(req, res);

    expect(db.applicant.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ firstName: "Ada", lastName: "Lovelace" }) }));
    expect(db.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previouslyWorkedAtHmcts: true,
          solicitorDetails: { upsert: { create: expect.objectContaining({ firmName: "Lovelace & Co", sraNumber: "123456" }), update: expect.anything() } }
        })
      })
    );
    expect(db.caseParty.upsert).toHaveBeenCalledTimes(2);
    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor/apply-to-join-hmcts/CMS-1/check-answers");
  });

  it("should null the employment dates when previously-worked is No (clear-on-change)", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ previouslyWorked: "no", "from-month": "", "from-year": "", "to-month": "", "to-year": "" }), db);

    await submit(req, res);

    expect(db.application.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null })
      })
    );
    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor/apply-to-join-hmcts/CMS-1/check-answers");
  });

  it("should re-render without writing when a required applicant field is missing", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ firstName: "" }), db);

    await submit(req, res);

    expect(db.applicant.update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(
      "solicitor-details",
      expect.objectContaining({ errors: expect.objectContaining({ firstName: "firstNameRequired" }) })
    );
  });

  it("should reject an SRA number that is not 6 to 8 digits", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ sraNumber: "abc" }), db);

    await submit(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-details", expect.objectContaining({ errors: expect.objectContaining({ sraNumber: "sraInvalid" }) }));
  });

  it("should require the employment dates on the Yes branch", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ "from-month": "", "from-year": "", "to-month": "", "to-year": "" }), db);

    await submit(req, res);

    expect(db.application.update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(
      "solicitor-details",
      expect.objectContaining({ errors: expect.objectContaining({ "from-month": "fromRequired", "to-month": "toRequired" }) })
    );
  });

  it("should reject two identical sponsors", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ sponsor2: "dev-1" }), db);

    await submit(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-details", expect.objectContaining({ errors: expect.objectContaining({ sponsor2: "sponsorDistinct" }) }));
  });

  it("should reject a sponsor not in the approved list", async () => {
    const db = makeDb();
    const { req, res } = run(validBody({ sponsor1: "not-approved" }), db);

    await submit(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-details", expect.objectContaining({ errors: expect.objectContaining({ sponsor1: "sponsorInvalid" }) }));
  });

  it("should bail to the solicitor start when the case has left DRAFT", async () => {
    const db = makeDb();
    db.$queryRaw.mockResolvedValue([{ state: "AWAITING_SPONSOR" }]);
    const { req, res } = run(validBody(), db);

    await submit(req, res);

    expect(db.applicant.update).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor");
  });
});
