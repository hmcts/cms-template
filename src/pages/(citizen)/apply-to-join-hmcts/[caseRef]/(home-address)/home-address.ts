import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { fieldErrors } from "#zod-validation";
import { cy, en } from "./home-address.i18n.js";

const BACK = "date-of-birth";
const NEXT = "previous-employment";

// Loose UK postcode shape — good enough for input validation.
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

// Messages are content keys resolved against the page content at render time.
const schema = z.object({
  line1: z.string().trim().min(1, "line1Required"),
  line2: z.string().trim().optional(),
  town: z.string().trim().min(1, "townRequired"),
  postcode: z.string().trim().min(1, "postcodeRequired").regex(UK_POSTCODE, "postcodeInvalid")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.dbTx((db) =>
    db.applicant.findFirst({ select: { address: { select: { line1: true, line2: true, town: true, postcode: true } } } })
  );
  const a = applicant?.address;
  render(req, res, { line1: a?.line1 ?? "", line2: a?.line2 ?? "", town: a?.town ?? "", postcode: a?.postcode ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, fieldErrors(parsed.error));
  }

  const { line1, line2, town, postcode } = parsed.data;
  const { caseId } = req;
  // One address per applicant: upsert it and keep the FK in step — read then
  // conditional write must share ONE transaction, so it's a single req.dbTx call.
  await req.dbTx(async (db) => {
    const applicant = await db.applicant.findUniqueOrThrow({ where: { caseId }, select: { addressId: true } });
    if (applicant.addressId) {
      await db.address.update({ where: { id: applicant.addressId }, data: { line1, line2, town, postcode } });
    } else {
      const address = await db.address.create({ data: { caseId, line1, line2, town, postcode } });
      await db.applicant.update({ where: { caseId }, data: { addressId: address.id } });
    }
  });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("home-address", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
