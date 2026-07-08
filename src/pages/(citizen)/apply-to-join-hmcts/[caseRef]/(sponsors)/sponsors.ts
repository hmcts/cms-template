import type { Response } from "express";
import { z } from "zod";
import { type ApprovedDeveloper, listApprovedDevelopers } from "#application";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";

const en = {
  title: "Choose your sponsors",
  intro: "Select two HMCTS developers with an approved application to sponsor you.",
  sponsor1Label: "First sponsor",
  sponsor2Label: "Second sponsor",
  chooseDefault: "Choose a developer",
  noneTitle: "There are no sponsors available yet",
  noneIntro: "Two HMCTS developers with an approved application are needed to sponsor you. None are available at the moment. Try again later.",
  errors: {
    sponsor1Required: "Select your first sponsor",
    sponsor2Required: "Select your second sponsor",
    distinct: "Choose two different sponsors",
    invalid: "Select a sponsor from the list"
  }
};

const cy = {
  title: "Dewiswch eich noddwyr",
  intro: "Dewiswch ddau ddatblygwr HMCTS sydd â chais wedi'i gymeradwyo i'ch noddi.",
  sponsor1Label: "Noddwr cyntaf",
  sponsor2Label: "Ail noddwr",
  chooseDefault: "Dewiswch ddatblygwr",
  noneTitle: "Nid oes noddwyr ar gael eto",
  noneIntro:
    "Mae angen dau ddatblygwr HMCTS sydd â chais wedi'i gymeradwyo i'ch noddi. Nid oes yr un ar gael ar hyn o bryd. Rhowch gynnig arall arni yn nes ymlaen.",
  errors: {
    sponsor1Required: "Dewiswch eich noddwr cyntaf",
    sponsor2Required: "Dewiswch eich ail noddwr",
    distinct: "Dewiswch ddau noddwr gwahanol",
    invalid: "Dewiswch noddwr o'r rhestr"
  }
};

const BACK = "experience";
const NEXT = "check-answers";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const developers = await listApprovedDevelopers(req.user.uid);
  const application = await req.db.application.findFirst({ select: { sponsor1UserId: true, sponsor2UserId: true } });
  render(req, res, developers, { sponsor1: application?.sponsor1UserId ?? "", sponsor2: application?.sponsor2UserId ?? "" }, {});
};

const postHandler = async (req: RequestWithCaseState, res: Response) => {
  const t = (res.locals.locale === "cy" ? cy : en).errors;
  const developers = await listApprovedDevelopers(req.user.uid);
  const allowed = new Set(developers.map((d) => d.userId));

  const parsed = z
    .object({
      sponsor1: z.string().trim().min(1, t.sponsor1Required),
      sponsor2: z.string().trim().min(1, t.sponsor2Required)
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return render(req, res, developers, req.body, fieldErrors(parsed.error));
  }

  const { sponsor1, sponsor2 } = parsed.data;
  const errors: Record<string, string> = {};
  if (!allowed.has(sponsor1)) {
    errors.sponsor1 = t.invalid;
  }
  if (!allowed.has(sponsor2)) {
    errors.sponsor2 = t.invalid;
  }
  if (!errors.sponsor1 && !errors.sponsor2 && sponsor1 === sponsor2) {
    errors.sponsor2 = t.distinct;
  }
  if (Object.keys(errors).length > 0) {
    return render(req, res, developers, req.body, errors);
  }

  await req.db.application.update({ where: { caseId: req.caseId }, data: { sponsor1UserId: sponsor1, sponsor2UserId: sponsor2 } });
  res.redirect(302, `/apply-to-join-hmcts/${req.params.caseRef}/${NEXT}`);
};

function render(
  req: RequestWithCaseState,
  res: Response,
  developers: ApprovedDeveloper[],
  values: Record<string, unknown>,
  errors: Record<string, string>
): void {
  const options = developers.map((d) => ({ value: d.userId, text: `${d.firstName} ${d.lastName}`.trim() }));
  res.render("sponsors", {
    en,
    cy,
    options,
    hasEnough: developers.length >= 2,
    values,
    errors,
    backHref: `/apply-to-join-hmcts/${req.params.caseRef}/${BACK}`
  });
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message]));
}

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), getHandler];
export const POST = [requireRole("citizen"), prismaClient(), requireCaseState("DRAFT"), postHandler];
