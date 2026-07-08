import type { Request, Response } from "express";
import { cy, en } from "./index.i18n.js";

export const GET = (_req: Request, res: Response) => {
  res.render("index", { en, cy });
};
