import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findCaseForCitizen = vi.hoisted(() => vi.fn());
const listSponsoredCases = vi.hoisted(() => vi.fn());
const refreshAllCaseRoles = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ findCaseForCitizen, listSponsoredCases, SPONSOR: "[SPONSOR]" }));
vi.mock("#ccd-client", () => ({ refreshAllCaseRoles }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));

import { GET } from "./index.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function run(caseRoles: Record<string, string[]> = {}) {
  const req = { user: { uid: "me" }, session: { caseRoles } } as unknown as Request;
  const res = { redirect: vi.fn(), render: vi.fn() } as unknown as Response;
  return { req, res };
}

beforeEach(() => {
  findCaseForCitizen.mockReset().mockResolvedValue(undefined);
  listSponsoredCases.mockReset().mockResolvedValue([]);
  refreshAllCaseRoles.mockReset().mockResolvedValue(undefined);
});

describe("citizen dashboard triage", () => {
  it("should redirect to start when the citizen has no case", async () => {
    const { req, res } = run();
    await handler(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/start");
    expect(res.render).not.toHaveBeenCalled();
    expect(refreshAllCaseRoles).not.toHaveBeenCalled();
  });

  it("should redirect to start when the case is still DRAFT", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "DRAFT" });
    const { req, res } = run();
    await handler(req, res);
    expect(res.redirect).toHaveBeenCalledWith(302, "/apply-to-join-hmcts/start");
    expect(refreshAllCaseRoles).not.toHaveBeenCalled();
  });

  it.each([
    "AWAITING_SPONSOR",
    "AWAITING_REVIEW",
    "APPROVED",
    "REJECTED"
  ] as const)("should render the dashboard for a submitted case in state %s", async (state) => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state });
    const { req, res } = run();
    await handler(req, res);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith("apply-to-join-hmcts/index", expect.objectContaining({ reference: "CMS-1", caseState: state }));
  });

  it("should offer the confirmation link only for AWAITING_SPONSOR", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "AWAITING_SPONSOR" });
    const { req, res } = run();
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith("apply-to-join-hmcts/index", expect.objectContaining({ hasConfirmation: true }));

    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    const second = run();
    await handler(second.req, second.res);
    expect(second.res.render).toHaveBeenCalledWith("apply-to-join-hmcts/index", expect.objectContaining({ hasConfirmation: false }));
  });
});

describe("citizen dashboard refresh + vouch list", () => {
  it("should refresh case roles before reading the vouch list on the render branch", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    const { req, res } = run();
    await handler(req, res);
    expect(refreshAllCaseRoles).toHaveBeenCalledWith(req);
  });

  it("should still render when the role refresh throws (falls back to cached roles)", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    refreshAllCaseRoles.mockRejectedValue(new Error("RAS down"));
    const { req, res } = run({ "ccd-9": ["[SPONSOR]"] });
    await handler(req, res);
    expect(res.render).toHaveBeenCalled();
    expect(listSponsoredCases).toHaveBeenCalledWith("me", ["ccd-9"]);
  });

  it("should select only ccd ids granting the sponsor role, excluding [CREATOR]-only", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    const { req, res } = run({
      "ccd-own": ["[CREATOR]"],
      "ccd-s1": ["[SPONSOR]"],
      "ccd-s2": ["[SPONSOR]"]
    });
    await handler(req, res);
    expect(listSponsoredCases).toHaveBeenCalledWith("me", ["ccd-s1", "ccd-s2"]);
  });

  it("should offer a live endorse link for an AWAITING_SPONSOR case the sponsor has not yet endorsed", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    listSponsoredCases.mockResolvedValue([
      { reference: "CMS-2", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: "ccd-s1", callerHasEndorsed: false }
    ]);
    const { req, res } = run({ "ccd-s1": ["[SPONSOR]"] });
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith(
      "apply-to-join-hmcts/index",
      expect.objectContaining({
        sponsoredCases: [{ reference: "CMS-2", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", canEndorse: true, hasEndorsed: false }]
      })
    );
  });

  it("should show the view/submitted variant once the sponsor has endorsed", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    listSponsoredCases.mockResolvedValue([
      { reference: "CMS-2", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: "ccd-s1", callerHasEndorsed: true }
    ]);
    const { req, res } = run({ "ccd-s1": ["[SPONSOR]"] });
    await handler(req, res);
    expect(res.render).toHaveBeenCalledWith(
      "apply-to-join-hmcts/index",
      expect.objectContaining({
        sponsoredCases: [{ reference: "CMS-2", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", canEndorse: false, hasEndorsed: true }]
      })
    );
  });

  it("should call listSponsoredCases with an empty list when there are no sponsor grants", async () => {
    findCaseForCitizen.mockResolvedValue({ reference: "CMS-1", state: "APPROVED" });
    const { req, res } = run({ "ccd-own": ["[CREATOR]"] });
    await handler(req, res);
    expect(listSponsoredCases).toHaveBeenCalledWith("me", []);
  });
});
