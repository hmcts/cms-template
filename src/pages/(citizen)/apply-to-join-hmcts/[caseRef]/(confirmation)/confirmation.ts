import type { Response } from "express";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./confirmation.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  const caseRow = await req.db.case.findFirst({ select: { reference: true } });
  if (!caseRow) {
    return res.status(404).end();
  }
  res.render("confirmation", { en, cy, reference: caseRow.reference });
};

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("AWAITING_SPONSOR"), getHandler];
