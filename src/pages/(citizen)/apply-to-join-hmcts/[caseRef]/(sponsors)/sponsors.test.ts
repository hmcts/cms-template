import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const deleteMany = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());
const findMany = vi.hoisted(() => vi.fn());
const queryRaw = vi.hoisted(() => vi.fn());
const listApprovedDevelopers = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ listApprovedDevelopers }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {},
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { POST } from "./sponsors.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { caseParty: { deleteMany, upsert, findMany }, $queryRaw: queryRaw };
  const req = {
    body,
    params: { caseRef: "CMS-1" },
    user: { uid: "me" },
    dbTx: (fn: (d: typeof db) => unknown) => fn(db),
    caseId: "case-uuid"
  } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  deleteMany.mockReset().mockResolvedValue({});
  upsert.mockReset().mockResolvedValue({});
  findMany.mockReset().mockResolvedValue([]);
  // Case-row lock returns a DRAFT row by default (membership still editable).
  queryRaw.mockReset().mockResolvedValue([{ state: "DRAFT" }]);
  listApprovedDevelopers.mockReset().mockResolvedValue([
    { userId: "dev-1", firstName: "Robin", lastName: "Sponsor" },
    { userId: "dev-2", firstName: "Sam", lastName: "Backer" }
  ]);
});

describe("sponsors submit", () => {
  it("should upsert two distinct valid sponsors as ranked party rows and advance", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "dev-2" });
    await submit(req, res);
    expect(upsert).toHaveBeenCalledWith({
      where: { caseId_role_rank: { caseId: "case-uuid", role: "SPONSOR", rank: 1 } },
      update: { userId: "dev-1" },
      create: { caseId: "case-uuid", role: "SPONSOR", rank: 1, userId: "dev-1" }
    });
    expect(upsert).toHaveBeenCalledWith({
      where: { caseId_role_rank: { caseId: "case-uuid", role: "SPONSOR", rank: 2 } },
      update: { userId: "dev-2" },
      create: { caseId: "case-uuid", role: "SPONSOR", rank: 2, userId: "dev-2" }
    });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/check-answers");
  });

  it("should not write and should redirect to triage when the case has left DRAFT", async () => {
    queryRaw.mockResolvedValue([{ state: "AWAITING_SPONSOR" }]);
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "dev-2" });
    await submit(req, res);
    expect(upsert).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts");
  });

  it("should reject the same sponsor chosen twice", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "dev-1" });
    await submit(req, res);
    expect(upsert).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("sponsors", expect.objectContaining({ errors: expect.objectContaining({ sponsor2: expect.any(String) }) }));
  });

  it("should reject a sponsor not in the approved list", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "stranger" });
    await submit(req, res);
    expect(upsert).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("sponsors", expect.objectContaining({ errors: expect.objectContaining({ sponsor2: expect.any(String) }) }));
  });
});
