import type { Request, Response } from "express";

const en = {
  title: "Application submitted",
  body: "Thank you. We'll be in touch by email once a reviewer has looked at your application.",
  caseRefLabel: "Your reference is"
};

const cy = {
  title: "Cais wedi'i gyflwyno",
  body: "Diolch. Byddwn mewn cysylltiad drwy e-bost unwaith y bydd adolygwr wedi edrych ar eich cais.",
  caseRefLabel: "Eich cyfeirnod yw"
};

export const GET = async (req: Request, res: Response) => {
  const ref = typeof req.query.ref === "string" ? req.query.ref : "";
  res.render("citizen-confirmation", { en, cy, caseRef: ref });
};
