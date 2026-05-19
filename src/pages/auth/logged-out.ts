import type { Request, Response } from "express";

const en = {
  title: "You have been signed out",
  back: "Return to start"
};

const cy = {
  title: "Rydych wedi'ch allgofnodi",
  back: "Dychwelyd i'r dudalen ddechrau"
};

export const GET = (_req: Request, res: Response) => {
  res.render("auth/logged-out", { en, cy });
};
