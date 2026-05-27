import type { Request, Response } from "express";
import { requireRole } from "../../middleware/require-role.js";

const en = {
  title: "Caseworker workbasket",
  intro: "You are signed in as a caseworker. The workbasket is built in ticket 11."
};

const cy = {
  title: "Basged waith gweithiwr achos",
  intro: "Rydych wedi'ch mewngofnodi fel gweithiwr achos. Bydd y fasged waith yn cael ei hadeiladu yn nhocyn 11."
};

const handler = (_req: Request, res: Response) => {
  res.render("index", { en, cy });
};

export const GET = [requireRole("caseworker"), handler];
