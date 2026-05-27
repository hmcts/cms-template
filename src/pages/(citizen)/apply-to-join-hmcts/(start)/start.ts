import type { Request, Response } from "express";
import { requireRole } from "../../../../middleware/require-role.js";

const en = {
  title: "Apply to join HMCTS as a developer",
  intro: "You are signed in as a citizen. The application journey is built in ticket 6."
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS fel datblygwr",
  intro: "Rydych wedi'ch mewngofnodi fel dinesydd. Bydd taith y cais yn cael ei adeiladu yn nhocyn 6."
};

const handler = (_req: Request, res: Response) => {
  res.render("citizen-start", { en, cy });
};

export const GET = [requireRole("citizen"), handler];
