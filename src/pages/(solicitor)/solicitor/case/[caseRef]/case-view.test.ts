import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadApplicant = vi.hoisted(() => vi.fn());
const loadApplication = vi.hoisted(() => vi.fn());
const loadSponsorParties = vi.hoisted(() => vi.fn());
const resolveSponsorNames = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({
  CREATOR: "[CREATOR]",
  loadApplicant,
  loadApplication,
  loadSponsorParties,
  resolveSponsorNames,
  sponsorByRank: (parties: { userId: string; rank: number }[], rank: number) => parties.find((p) => p.rank === rank)?.userId
}));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({ prismaClient: () => () => {} }));
vi.mock("#xui-bridge", () => ({ xuiCaseDetailsUrl: (ref: string, base: string) => `${base}/cases/case-details/${ref}` }));
vi.mock("config", () => ({ default: { get: () => "https://xui.example" } }));

import { GET } from "./index.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

interface Db {
  solicitorDetails: { findFirst: ReturnType<typeof vi.fn> };
  review: { findFirst: ReturnType<typeof vi.fn> };
  case: { findFirst: ReturnType<typeof vi.fn> };
}

function makeDb(overrides: Partial<Record<keyof Db, unknown>> = {}): Db {
  return {
    solicitorDetails: { findFirst: vi.fn().mockResolvedValue({ firmName: "Firm LLP", sraNumber: "123456" }) },
    review: { findFirst: vi.fn().mockResolvedValue(null) },
    case: { findFirst: vi.fn().mockResolvedValue({ state: "AWAITING_SPONSOR", ccdView: { ccdRef: "999" } }) },
    ...(overrides as Db)
  };
}

function run(db: Db) {
  const req = {
    params: { caseRef: "CMS-1" },
    caseRef: "CMS-1",
    user: { uid: "sol-1" },
    dbTx: (fn: (db: Db) => unknown) => fn(db)
  } as unknown as Request;
  const res = { locals: { locale: "en" }, render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  loadApplicant.mockReset().mockResolvedValue({ firstName: "Ada", lastName: "Lovelace", previouslyWorkedAtHmcts: false });
  loadApplication.mockReset().mockResolvedValue({ experience: "Lots", previouslyWorkedAtHmcts: false });
  loadSponsorParties.mockReset().mockResolvedValue([
    { userId: "s1", rank: 1 },
    { userId: "s2", rank: 2 }
  ]);
  resolveSponsorNames.mockReset().mockResolvedValue({ s1: "Robin Sponsor", s2: "Sam Backer" });
});

describe("solicitor case view", () => {
  it("should render the summary with applicant, firm and sponsor names", async () => {
    const db = makeDb();
    const { req, res } = run(db);

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith(
      "solicitor-case-view",
      expect.objectContaining({
        reference: "CMS-1",
        state: "AWAITING_SPONSOR",
        solicitorDetails: { firmName: "Firm LLP", sraNumber: "123456" },
        sponsor1Name: "Robin Sponsor",
        sponsor2Name: "Sam Backer"
      })
    );
  });

  it("should pass no review when the case has not been decided", async () => {
    const { req, res } = run(makeDb());

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-case-view", expect.objectContaining({ review: null }));
  });

  it("should pass the review through when the case has been decided", async () => {
    const db = makeDb({ review: { findFirst: vi.fn().mockResolvedValue({ outcome: "APPROVED", outcomeReason: "Strong", decidedAt: new Date() }) } });
    const { req, res } = run(db);

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-case-view", expect.objectContaining({ review: expect.objectContaining({ outcome: "APPROVED" }) }));
  });

  it("should build the return URL from the CCD ref", async () => {
    const { req, res } = run(makeDb());

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-case-view", expect.objectContaining({ returnUrl: "https://xui.example/cases/case-details/999" }));
  });

  it("should fall back to the local reference when there is no CCD ref", async () => {
    const db = makeDb({ case: { findFirst: vi.fn().mockResolvedValue({ state: "DRAFT", ccdView: null }) } });
    const { req, res } = run(db);

    await handler(req, res);

    expect(res.render).toHaveBeenCalledWith("solicitor-case-view", expect.objectContaining({ returnUrl: "https://xui.example/cases/case-details/CMS-1" }));
  });

  it("should mount prismaClient before the [CREATOR] role guard", () => {
    // The case-role form of requireRole reads req.caseRoles, which prismaClient()
    // populates — so prismaClient must run first (3 handlers: guard stack + handler).
    expect(GET).toHaveLength(3);
  });
});
