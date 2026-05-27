import type { Request, Response } from "express";
import { requireRole } from "../../middleware/require-role.js";

const en = {
  title: "Your candidates",
  intro: "You are signed in as a solicitor. The case list is built in ticket 10."
};

const cy = {
  title: "Eich ymgeiswyr",
  intro: "Rydych wedi'ch mewngofnodi fel cyfreithiwr. Bydd y rhestr achosion yn cael ei hadeiladu yn nhocyn 10."
};

const handler = (_req: Request, res: Response) => {
  res.render("solicitor-case-list", { en, cy });
};

export const GET = [requireRole("solicitor"), handler];
