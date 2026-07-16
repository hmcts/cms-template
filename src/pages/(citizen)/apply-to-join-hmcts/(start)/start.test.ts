import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createDraftCase = vi.hoisted(() => vi.fn());
const findCaseForCitizen = vi.hoisted(() => vi.fn());
const refreshCaseRoles = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ createDraftCase, findCaseForCitizen }));
vi.mock("#ccd-client", () => ({ refreshCaseRoles }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));
vi.mock("#prisma-client", () => ({
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { GET, POST } from "./start.js";

const getHandler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;
const submit = POST[POST.length - 1] as (req: Request, res: Response) => Promise<void>;

function run() {
  const req = { params: {}, user: { uid: "me", accessToken: "t" } } as unknown as Request;
  const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  createDraftCase.mockReset().mockResolvedValue({ caseRef: "CMS-9", ccdId: "999" });
  findCaseForCitizen.mockReset().mockResolvedValue(undefined);
  refreshCaseRoles.mockReset().mockResolvedValue(undefined);
});

describe("start GET", () => {
  it("should render the fresh start page when the citizen has no case", async () => {
    const { req, res } = run();
    await getHandler(req, res);
    expect(res.render).toHaveBeenCalledWith("start", expect.objectContaining({ draftRef: undefined }));
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it("should render a resumable draft when the citizen has a DRAFT case", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-DRAFT", state: "DRAFT" });
    const { req, res } = run();
    await getHandler(req, res);
    expect(res.render).toHaveBeenCalledWith("start", expect.objectContaining({ draftRef: "CMS-DRAFT" }));
  });

  it("should redirect an already-applied citizen to their dashboard (no second application)", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-APPROVED", state: "APPROVED" });
    const { req, res } = run();
    await getHandler(req, res);
    expect(res.render).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts");
  });
});

describe("start submit", () => {
  it("should create a case and enter the journey when no case exists", async () => {
    const { req, res } = run();
    await submit(req, res);
    expect(createDraftCase).toHaveBeenCalledWith(req.user);
    expect(refreshCaseRoles).toHaveBeenCalledWith(req, "999");
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-9/name");
  });

  it("should NOT create a second case when a draft already exists — resume instead", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-EXISTING", state: "DRAFT" });
    const { req, res } = run();
    await submit(req, res);
    expect(createDraftCase).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/CMS-EXISTING/check-answers");
  });

  it("should NOT create a second case when already applied — bounce to dashboard", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-APPROVED", state: "APPROVED" });
    const { req, res } = run();
    await submit(req, res);
    expect(createDraftCase).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts");
  });
});
