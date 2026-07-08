import type { Request, Response } from "express";
import { requireRole } from "#oidc";
import { cy, en } from "./solicitor.i18n.js";

const getHandler = (_req: Request, res: Response) => {
  res.render("solicitor", { en, cy });
};

export const GET = [requireRole("solicitor"), getHandler];
