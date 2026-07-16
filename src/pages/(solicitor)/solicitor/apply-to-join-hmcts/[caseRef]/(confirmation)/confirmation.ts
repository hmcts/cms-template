import config from "config";
import type { Response } from "express";
import { requireRole } from "#oidc";
import { CaseState, prismaClient, type RequestWithCaseState, requireCaseState } from "#prisma-client";
import { xuiCaseDetailsUrl } from "#xui-bridge";
import { cy, en } from "./confirmation.i18n.js";

const getHandler = async (req: RequestWithCaseState, res: Response) => {
  // XUI addresses cases by their CCD reference, so the return link uses ccdRef
  // (falling back to the local reference if the proxy sync hasn't landed).
  const view = await req.dbTx((db) => db.ccdCaseView.findFirst({ select: { ccdRef: true } }));
  const xuiRef = view?.ccdRef ?? req.caseRef;
  const returnUrl = xuiCaseDetailsUrl(xuiRef, config.get<string>("xui.baseUri"));
  res.render("solicitor-confirmation", { en, cy, reference: req.caseRef, returnUrl });
};

export const GET = [requireRole("solicitor"), prismaClient(), requireCaseState(CaseState.AWAITING_SPONSOR), getHandler];
