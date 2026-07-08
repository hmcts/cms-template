import type { Response } from "express";
import { requireRole } from "#oidc";
import { prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { cy, en } from "./confirmation.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  res.render("confirmation", { en, cy, reference: req.caseRef });
};

export const GET = [requireRole("citizen"), prismaClient(), requireCaseState("AWAITING_SPONSOR"), getHandler];
