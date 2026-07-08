import type { Response } from "express";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";

const en = {
  title: "Application submitted",
  referenceLabel: "Your reference number",
  whatNextHeading: "What happens next",
  whatNext: "Your two sponsors will be asked to provide a supporting statement. Once both have responded, a caseworker will review your application."
};

const cy = {
  title: "Cais wedi'i gyflwyno",
  referenceLabel: "Eich rhif cyfeirnod",
  whatNextHeading: "Beth sy'n digwydd nesaf",
  whatNext: "Bydd gofyn i'ch dau noddwr ddarparu datganiad ategol. Unwaith y bydd y ddau wedi ymateb, bydd gweithiwr achos yn adolygu'ch cais."
};

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const caseRow = await req.db.case.findFirst({ select: { reference: true } });
  if (!caseRow) {
    return res.status(404).end();
  }
  res.render("confirmation", { en, cy, reference: caseRow.reference });
};

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("AWAITING_SPONSOR"), getHandler];
