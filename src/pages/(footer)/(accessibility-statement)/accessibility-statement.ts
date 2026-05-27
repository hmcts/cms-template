import type { Request, Response } from "express";

const en = {
  title: "Accessibility statement",
  intro: "This service is committed to meeting accessibility standards. This page is a placeholder for the full statement."
};

const cy = {
  title: "Datganiad hygyrchedd",
  intro: "Mae'r gwasanaeth hwn yn ymrwymedig i fodloni safonau hygyrchedd. Mae'r dudalen hon yn deiliad lle ar gyfer y datganiad llawn."
};

export const GET = async (_req: Request, res: Response) => {
  res.render("accessibility-statement", { en, cy });
};
