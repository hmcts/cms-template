import { beforeEach, describe, expect, it, vi } from "vitest";

const createCase = vi.hoisted(() => vi.fn());
const withCaseImpl = vi.hoisted(() => vi.fn());
const applicantFindFirst = vi.hoisted(() => vi.fn());
vi.mock("#ccd-client", () => ({ createCase }));
vi.mock("#prisma-client", () => ({
  withCase: withCaseImpl,
  withBypass: (fn: (db: unknown) => unknown) => fn({ applicant: { findFirst: applicantFindFirst } }),
  CaseState: { DRAFT: "DRAFT", AWAITING_SPONSOR: "AWAITING_SPONSOR", AWAITING_REVIEW: "AWAITING_REVIEW", APPROVED: "APPROVED", REJECTED: "REJECTED" }
}));

import { createDraftCase, createSolicitorDraftCase, findCaseForCitizen } from "./case-service.js";

const user = { uid: "u-1", accessToken: "t" } as never;

beforeEach(() => {
  createCase.mockReset().mockResolvedValue({ caseRef: "CMS-9", ccdId: "999" });
  applicantFindFirst.mockReset().mockResolvedValue(null);
  withCaseImpl.mockReset().mockImplementation(async (_u: unknown, _id: string, fn: (db: unknown) => unknown) =>
    fn({
      case: { create: vi.fn() },
      ccdCaseView: { create: vi.fn() },
      applicant: { create: vi.fn() },
      application: { create: vi.fn() },
      solicitorDetails: { create: vi.fn().mockResolvedValue({ id: "sd-1" }) }
    })
  );
});

describe("createDraftCase", () => {
  it("should create the CCD proxy case and the local shell, returning the ref + ccd id", async () => {
    const result = await createDraftCase(user);

    expect(createCase).toHaveBeenCalledWith(user, {});
    expect(withCaseImpl).toHaveBeenCalledWith({ id: "u-1", roles: ["[CREATOR]"], parties: [] }, expect.any(String), expect.any(Function));
    expect(result).toEqual({ caseRef: "CMS-9", ccdId: "999" });
  });

  it("should create the four local rows keyed by the same case id inside the transaction", async () => {
    const caseCreate = vi.fn();
    const ccdCaseViewCreate = vi.fn();
    const applicantCreate = vi.fn();
    const applicationCreate = vi.fn();
    withCaseImpl.mockImplementation(async (_u: unknown, _id: string, fn: (db: unknown) => unknown) =>
      fn({
        case: { create: caseCreate },
        ccdCaseView: { create: ccdCaseViewCreate },
        applicant: { create: applicantCreate },
        application: { create: applicationCreate }
      })
    );

    await createDraftCase(user);

    const caseId = caseCreate.mock.calls[0][0].data.id;
    expect(caseCreate).toHaveBeenCalledWith({ data: { id: caseId, reference: "CMS-9", state: "DRAFT" } });
    expect(ccdCaseViewCreate).toHaveBeenCalledWith({ data: { caseId, state: "DRAFT", ccdRef: "999" } });
    expect(applicantCreate).toHaveBeenCalledWith({ data: { caseId, userId: "u-1" } });
    expect(applicationCreate).toHaveBeenCalledWith({ data: { caseId } });
  });
});

describe("createSolicitorDraftCase", () => {
  it("should create the CCD proxy case and the local shell, returning the ref + ccd id", async () => {
    const result = await createSolicitorDraftCase(user);

    expect(createCase).toHaveBeenCalledWith(user, {});
    expect(withCaseImpl).toHaveBeenCalledWith({ id: "u-1", roles: ["[CREATOR]"], parties: [] }, expect.any(String), expect.any(Function));
    expect(result).toEqual({ caseRef: "CMS-9", ccdId: "999" });
  });

  it("should leave Applicant.userId null and record the solicitor on SolicitorDetails", async () => {
    const caseCreate = vi.fn();
    const applicantCreate = vi.fn();
    const applicationCreate = vi.fn();
    const solicitorDetailsCreate = vi.fn().mockResolvedValue({ id: "sd-1" });
    withCaseImpl.mockImplementation(async (_u: unknown, _id: string, fn: (db: unknown) => unknown) =>
      fn({
        case: { create: caseCreate },
        ccdCaseView: { create: vi.fn() },
        applicant: { create: applicantCreate },
        application: { create: applicationCreate },
        solicitorDetails: { create: solicitorDetailsCreate }
      })
    );

    await createSolicitorDraftCase(user);

    const caseId = caseCreate.mock.calls[0][0].data.id;
    expect(applicantCreate).toHaveBeenCalledWith({ data: { caseId, userId: null } });
    expect(solicitorDetailsCreate).toHaveBeenCalledWith({ data: { caseId, solicitorUserId: "u-1" } });
    expect(applicationCreate).toHaveBeenCalledWith({ data: { caseId, solicitorDetailsId: "sd-1" } });
  });
});

describe("findCaseForCitizen", () => {
  it("should return undefined without querying when there is no uid", async () => {
    expect(await findCaseForCitizen(undefined)).toBeUndefined();
    expect(applicantFindFirst).not.toHaveBeenCalled();
  });

  it("should return undefined when the citizen has no case", async () => {
    applicantFindFirst.mockResolvedValue(null);

    expect(await findCaseForCitizen("u-1")).toBeUndefined();
    expect(applicantFindFirst).toHaveBeenCalledWith({
      where: { userId: "u-1" },
      select: { case: { select: { reference: true, state: true } } }
    });
  });

  it("should return the reference and state of the citizen's case", async () => {
    applicantFindFirst.mockResolvedValue({ case: { reference: "CMS-EXISTING", state: "AWAITING_SPONSOR" } });

    expect(await findCaseForCitizen("u-1")).toEqual({ reference: "CMS-EXISTING", state: "AWAITING_SPONSOR" });
  });
});
