import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
const listApprovedDevelopers = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ listApprovedDevelopers }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  prismaClient: () => () => {},
  requireCaseState: () => () => {}
}));

import { POST } from "./sponsors.js";

const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(body: Record<string, unknown>) {
  const db = { application: { update, findFirst: vi.fn() } };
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
  update.mockReset().mockResolvedValue({});
  listApprovedDevelopers.mockReset().mockResolvedValue([
    { userId: "dev-1", firstName: "Robin", lastName: "Sponsor" },
    { userId: "dev-2", firstName: "Sam", lastName: "Backer" }
  ]);
});

describe("sponsors submit", () => {
  it("should persist two distinct valid sponsors and advance", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "dev-2" });
    await submit(req, res);
    expect(update).toHaveBeenCalledWith({ where: { caseId: "case-uuid" }, data: { sponsor1UserId: "dev-1", sponsor2UserId: "dev-2" } });
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-1/check-answers");
  });

  it("should reject the same sponsor chosen twice", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "dev-1" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("sponsors", expect.objectContaining({ errors: expect.objectContaining({ sponsor2: expect.any(String) }) }));
  });

  it("should reject a sponsor not in the approved list", async () => {
    const { req, res } = run({ sponsor1: "dev-1", sponsor2: "stranger" });
    await submit(req, res);
    expect(update).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("sponsors", expect.objectContaining({ errors: expect.objectContaining({ sponsor2: expect.any(String) }) }));
  });
});
