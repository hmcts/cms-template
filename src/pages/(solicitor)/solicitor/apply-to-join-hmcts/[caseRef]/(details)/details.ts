import type { Response } from "express";
import { z } from "zod";
import { type ApprovedDeveloper, listApprovedDevelopers, loadSponsorParties, sponsorByRank } from "#case";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { fieldErrors, parseDayMonthYear, parseMonthYear } from "#zod-validation";
import { cy, en } from "./details.i18n.js";

const NEXT = "check-answers";
const MIN_AGE = 16;
const MAX_NAME_LENGTH = 100;
const MAX_FIRM_LENGTH = 200;
const EXPERIENCE_MIN = 10;
const EXPERIENCE_MAX = 2000;

// Loose UK postcode shape — good enough for input validation (matches the
// citizen home-address page).
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
// SRA number — 6–8 digits. Deliberately simple; the SRA's own format is richer.
const SRA_NUMBER = /^\d{6,8}$/;

// The condensed single-page schema: the citizen field rules restated once
// (name/address/experience/previously-worked) plus the solicitor firm fields.
// Messages are content keys resolved against the page content at render time.
// Dates (DOB + employment) and sponsor-list membership are validated
// separately in the handler because they need parsing / the approved list.
const schema = z.object({
  firstName: z.string().trim().min(1, "firstNameRequired").max(MAX_NAME_LENGTH, "firstNameTooLong"),
  lastName: z.string().trim().min(1, "lastNameRequired").max(MAX_NAME_LENGTH, "lastNameTooLong"),
  line1: z.string().trim().min(1, "line1Required"),
  line2: z.string().trim().optional(),
  town: z.string().trim().min(1, "townRequired"),
  postcode: z.string().trim().min(1, "postcodeRequired").regex(UK_POSTCODE, "postcodeInvalid"),
  previouslyWorked: z.enum(["yes", "no"], { message: "workedRequired" }),
  experience: z.string().trim().min(1, "experienceRequired").min(EXPERIENCE_MIN, "experienceTooShort").max(EXPERIENCE_MAX, "experienceTooLong"),
  firmName: z.string().trim().min(1, "firmNameRequired").max(MAX_FIRM_LENGTH, "firmNameTooLong"),
  sraNumber: z.string().trim().min(1, "sraRequired").regex(SRA_NUMBER, "sraInvalid"),
  sponsor1: z.string().trim().min(1, "sponsor1Required"),
  sponsor2: z.string().trim().min(1, "sponsor2Required")
});

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const { applicant, application, parties } = await req.dbTx(async (db) => ({
    applicant: await db.applicant.findFirst({
      select: { firstName: true, lastName: true, dateOfBirth: true, address: { select: { line1: true, line2: true, town: true, postcode: true } } }
    }),
    application: await db.application.findFirst({
      select: {
        experience: true,
        previouslyWorkedAtHmcts: true,
        previousEmploymentFrom: true,
        previousEmploymentTo: true,
        solicitorDetails: { select: { firmName: true, sraNumber: true } }
      }
    }),
    parties: await loadSponsorParties(db)
  }));

  const dob = applicant?.dateOfBirth;
  const worked = application?.previouslyWorkedAtHmcts;
  const values = {
    firstName: applicant?.firstName ?? "",
    lastName: applicant?.lastName ?? "",
    ...(dob ? { "dob-day": String(dob.getUTCDate()), "dob-month": String(dob.getUTCMonth() + 1), "dob-year": String(dob.getUTCFullYear()) } : {}),
    line1: applicant?.address?.line1 ?? "",
    line2: applicant?.address?.line2 ?? "",
    town: applicant?.address?.town ?? "",
    postcode: applicant?.address?.postcode ?? "",
    previouslyWorked: worked === true ? "yes" : worked === false ? "no" : "",
    ...monthYear("from", application?.previousEmploymentFrom),
    ...monthYear("to", application?.previousEmploymentTo),
    experience: application?.experience ?? "",
    firmName: application?.solicitorDetails?.firmName ?? "",
    sraNumber: application?.solicitorDetails?.sraNumber ?? "",
    sponsor1: sponsorByRank(parties, 1) ?? "",
    sponsor2: sponsorByRank(parties, 2) ?? ""
  };
  render(res, developers, values, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const allowed = new Set(developers.map((d) => d.userId));
  const body = req.body as Record<string, unknown>;

  const errors: Record<string, string> = {};
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    Object.assign(errors, fieldErrors(parsed.error));
  }

  // Date of birth — parse then apply the applicant's own rules (past, >= 16).
  const dob = parseDob(body);
  if (dob.error) {
    errors["dob-day"] = dob.error;
  }

  // Employment dates — required and validated only on the Yes branch.
  const worked = body.previouslyWorked;
  const from = parseMonthYear(body, "from", { required: "fromRequired", invalid: "fromInvalid" });
  const to = parseMonthYear(body, "to", { required: "toRequired", invalid: "toInvalid" });
  if (worked === "yes") {
    if (from.error) {
      errors["from-month"] = from.error;
    }
    if (to.error) {
      errors["to-month"] = to.error;
    }
    if (from.date && to.date) {
      if (from.date.getTime() >= Date.now() || to.date.getTime() >= Date.now()) {
        errors["from-month"] = "employmentFuture";
      } else if (from.date > to.date) {
        errors["to-month"] = "employmentOrder";
      }
    }
  }

  // Sponsors — must be in the approved list and distinct (the schema already
  // caught empties). Never trust the client's option values.
  const sponsor1 = String(body.sponsor1 ?? "").trim();
  const sponsor2 = String(body.sponsor2 ?? "").trim();
  if (sponsor1 && !allowed.has(sponsor1)) {
    errors.sponsor1 = "sponsorInvalid";
  }
  if (sponsor2 && !allowed.has(sponsor2)) {
    errors.sponsor2 = "sponsorInvalid";
  }
  if (!errors.sponsor1 && !errors.sponsor2 && sponsor1 && sponsor2 && sponsor1 === sponsor2) {
    errors.sponsor2 = "sponsorDistinct";
  }

  if (Object.keys(errors).length > 0) {
    return render(res, developers, body, errors);
  }

  const data = (parsed as z.SafeParseSuccess<z.infer<typeof schema>>).data;
  const { caseId } = req;

  // Persist the whole draft in one locked transaction: lock the case row
  // FOR UPDATE, re-check DRAFT (the authoritative gate — requireCaseState reads
  // a pre-gate snapshot), then write applicant, address, application, firm
  // details and the two sponsor party rows. If the case has left DRAFT,
  // membership is frozen — bail rather than write picks the RAS grants won't
  // match. Mirrors the citizen sponsors page's concurrency handling.
  const stillDraft = await req.dbTx(async (db) => {
    const [row] = await db.$queryRaw<{ state: CaseState }[]>`SELECT state FROM case_data WHERE id = ${caseId}::uuid FOR UPDATE`;
    if (!row || row.state !== CaseState.DRAFT) {
      return false;
    }

    await db.applicant.update({ where: { caseId }, data: { firstName: data.firstName, lastName: data.lastName, dateOfBirth: dob.date } });
    const applicant = await db.applicant.findUniqueOrThrow({ where: { caseId }, select: { addressId: true } });
    if (applicant.addressId) {
      await db.address.update({ where: { id: applicant.addressId }, data: { line1: data.line1, line2: data.line2, town: data.town, postcode: data.postcode } });
    } else {
      const address = await db.address.create({ data: { caseId, line1: data.line1, line2: data.line2, town: data.town, postcode: data.postcode } });
      await db.applicant.update({ where: { caseId }, data: { addressId: address.id } });
    }

    // Answering No clears any dates entered on a previous Yes — the
    // "changing your answer clears data" rule, on the single submit.
    const employment =
      data.previouslyWorked === "yes"
        ? { previouslyWorkedAtHmcts: true, previousEmploymentFrom: from.date, previousEmploymentTo: to.date }
        : { previouslyWorkedAtHmcts: false, previousEmploymentFrom: null, previousEmploymentTo: null };
    await db.application.update({
      where: { caseId },
      data: {
        experience: data.experience,
        ...employment,
        solicitorDetails: {
          upsert: { create: { caseId, firmName: data.firmName, sraNumber: data.sraNumber }, update: { firmName: data.firmName, sraNumber: data.sraNumber } }
        }
      }
    });

    // Upsert per (caseId, role, rank) keeps the write idempotent; clear a prior
    // pick that now moves to the other rank first so the (caseId, role, userId)
    // unique constraint can't collide mid-write (docs/role-rework).
    await db.caseParty.deleteMany({ where: { caseId, role: "SPONSOR", userId: { in: [sponsor1, sponsor2] } } });
    await db.caseParty.upsert({
      where: { caseId_role_rank: { caseId, role: "SPONSOR", rank: 1 } },
      update: { userId: sponsor1 },
      create: { caseId, role: "SPONSOR", rank: 1, userId: sponsor1 }
    });
    await db.caseParty.upsert({
      where: { caseId_role_rank: { caseId, role: "SPONSOR", rank: 2 } },
      update: { userId: sponsor2 },
      create: { caseId, role: "SPONSOR", rank: 2, userId: sponsor2 }
    });
    return true;
  });

  if (!stillDraft) {
    return res.redirect(302, "/solicitor");
  }
  res.redirect(302, `/solicitor/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

// Parse the 3-part DOB input, then apply the applicant's own rules. Returns a
// content key on failure — resolved at render time.
function parseDob(body: Record<string, unknown>): { date?: Date; error?: string } {
  const parsed = parseDayMonthYear(body, "dob", { required: "dobRequired", invalid: "dobInvalid" });
  if (!parsed.date) {
    return parsed;
  }
  const now = new Date();
  if (parsed.date.getTime() >= now.getTime()) {
    return { error: "dobFuture" };
  }
  const sixteenthBirthday = new Date(Date.UTC(parsed.date.getUTCFullYear() + MIN_AGE, parsed.date.getUTCMonth(), parsed.date.getUTCDate()));
  if (sixteenthBirthday.getTime() > now.getTime()) {
    return { error: "dobTooYoung" };
  }
  return { date: parsed.date };
}

function monthYear(prefix: string, date: Date | null | undefined): Record<string, string> {
  if (!date) {
    return {};
  }
  return { [`${prefix}-month`]: String(date.getUTCMonth() + 1), [`${prefix}-year`]: String(date.getUTCFullYear()) };
}

function render(res: Response, developers: ApprovedDeveloper[], values: Record<string, unknown>, errors: Record<string, string>): void {
  const options = developers.map((d) => ({ value: d.userId, text: `${d.firstName} ${d.lastName}`.trim() }));
  res.render("solicitor-details", {
    en,
    cy,
    values,
    errors,
    options,
    hasEnough: developers.length >= 2,
    minAge: MIN_AGE,
    maxNameLength: MAX_NAME_LENGTH,
    maxFirmLength: MAX_FIRM_LENGTH,
    minExperience: EXPERIENCE_MIN,
    maxExperience: EXPERIENCE_MAX,
    maxlength: EXPERIENCE_MAX
  });
}

export const GET = [requireRole("solicitor"), prismaClient(), requireCaseState(CaseState.DRAFT), getHandler];
export const POST = [requireRole("solicitor"), prismaClient(), requireCaseState(CaseState.DRAFT), postHandler];
