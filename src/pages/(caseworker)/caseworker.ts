import type { Request, Response } from "express";
import { requireRole } from "#oidc";
import { cy, en } from "./caseworker.i18n.js";

const getHandler = (_req: Request, res: Response) => {
  res.render("caseworker", { en, cy });
};

export const GET = [requireRole("caseworker"), getHandler];
