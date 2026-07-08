import type { Request, Response } from "express";
import { requireRole } from "#oidc";

const en = {
  title: "Your candidates",
  intro: "You are signed in as a solicitor. The case list is built in ticket 10."
};

const cy = {
  title: "Eich ymgeiswyr",
  intro: "Rydych wedi'ch mewngofnodi fel cyfreithiwr. Bydd y rhestr achosion yn cael ei hadeiladu yn nhocyn 10."
};

const getHandler = (_req: Request, res: Response) => {
  res.render("solicitor", { en, cy });
};

export const GET = [requireRole("solicitor"), getHandler];
