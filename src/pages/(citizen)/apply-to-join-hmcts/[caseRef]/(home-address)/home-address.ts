import type { Response } from "express";
import { z } from "zod";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";

const en = {
  title: "What is your home address?",
  line1Label: "Address line 1",
  line2Label: "Address line 2 (optional)",
  townLabel: "Town or city",
  postcodeLabel: "Postcode",
  errors: {
    line1Required: "Enter the first line of your address",
    townRequired: "Enter your town or city",
    postcodeRequired: "Enter your postcode",
    postcodeInvalid: "Enter a valid UK postcode"
  }
};

const cy = {
  title: "Beth yw eich cyfeiriad cartref?",
  line1Label: "Llinell cyfeiriad 1",
  line2Label: "Llinell cyfeiriad 2 (dewisol)",
  townLabel: "Tref neu ddinas",
  postcodeLabel: "Cod post",
  errors: {
    line1Required: "Rhowch linell gyntaf eich cyfeiriad",
    townRequired: "Rhowch eich tref neu ddinas",
    postcodeRequired: "Rhowch eich cod post",
    postcodeInvalid: "Rhowch god post DU dilys"
  }
};

const BACK = "date-of-birth";
const NEXT = "previous-employment";

// Loose UK postcode shape — good enough for input validation.
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

const schema = (t: typeof en.errors) =>
  z.object({
    line1: z.string().trim().min(1, t.line1Required),
    line2: z.string().trim().optional(),
    town: z.string().trim().min(1, t.townRequired),
    postcode: z.string().trim().min(1, t.postcodeRequired).regex(UK_POSTCODE, t.postcodeInvalid)
  });

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const applicant = await req.db.applicant.findFirst({ select: { address: { select: { line1: true, line2: true, town: true, postcode: true } } } });
  const a = applicant?.address;
  render(req, res, { line1: a?.line1 ?? "", line2: a?.line2 ?? "", town: a?.town ?? "", postcode: a?.postcode ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const parsed = schema(t).safeParse(req.body);
  if (!parsed.success) {
    return render(req, res, req.body, fieldErrors(parsed.error));
  }

  const { line1, line2, town, postcode } = parsed.data;
  const { db, caseId } = req;
  // One address per applicant: upsert it and keep the FK in step.
  const applicant = await db.applicant.findUniqueOrThrow({ where: { caseId }, select: { addressId: true } });
  if (applicant.addressId) {
    await db.address.update({ where: { id: applicant.addressId }, data: { line1, line2, town, postcode } });
  } else {
    const address = await db.address.create({ data: { caseId, line1, line2, town, postcode } });
    await db.applicant.update({ where: { caseId }, data: { addressId: address.id } });
  }
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(req: RequestWithCaseState, res: Response, values: Record<string, unknown>, errors: Record<string, string>): void {
  res.render("home-address", { en, cy, values, errors, backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}` });
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message]));
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
