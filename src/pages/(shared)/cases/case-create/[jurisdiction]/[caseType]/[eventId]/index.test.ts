import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createSolicitorDraftCase = vi.hoisted(() => vi.fn());
const refreshCaseRoles = vi.hoisted(() => vi.fn());
vi.mock("#case", () => ({ createSolicitorDraftCase }));
vi.mock("#ccd-client", () => ({ refreshCaseRoles }));
vi.mock("#oidc", () => ({ requireRole: () => () => {} }));

import { GET } from "./index.js";

const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

function makeReq(eventId: string): Request {
  return {
    params: { jurisdiction: "CMS", caseType: "CMS", eventId },
    user: { uid: "sol-1", userType: "solicitor" }
  } as unknown as Request;
}

function makeRes() {
  const res = { redirect: vi.fn(), status: vi.fn(), render: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response & typeof res;
}

beforeEach(() => {
  createSolicitorDraftCase.mockReset().mockResolvedValue({ caseRef: "CMS-42", ccdId: "999" });
  refreshCaseRoles.mockReset().mockResolvedValue(undefined);
});

describe("XUI case-create inbound dispatcher", () => {
  it("should create a solicitor draft case and redirect into the details page for the ext:createCase event", async () => {
    const req = makeReq("ext:createCase");
    const res = makeRes();

    await handler(req, res);

    expect(createSolicitorDraftCase).toHaveBeenCalledWith(req.user);
    expect(refreshCaseRoles).toHaveBeenCalledWith(req, "999");
    expect(res.redirect).toHaveBeenCalledWith(302, "/solicitor/apply-to-join-hmcts/CMS-42/details");
  });

  it("should 404 + render unknown-event for unrecognised event ids", async () => {
    const req = makeReq("somethingElse");
    const res = makeRes();

    await handler(req, res);

    expect(createSolicitorDraftCase).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("_errors/unknown-event", expect.objectContaining({ eventId: "somethingElse" }));
  });
});
