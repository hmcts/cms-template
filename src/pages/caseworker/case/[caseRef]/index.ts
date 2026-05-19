import type { Request, Response } from "express";
import { findByCaseRef, findById } from "../../../../libs/developer-application/service.js";
import { prismaClient } from "../../../../middleware/prisma-client.js";
import { requireRole } from "../../../../middleware/require-role.js";

const en = {
  title: "Application detail",
  notFound: "We couldn't find a case with that reference.",
  reviewLink: "Review this application"
};

const cy = {
  title: "Manylion y cais",
  notFound: "Ni allem ddod o hyd i achos gyda'r cyfeirnod hwnnw.",
  reviewLink: "Adolygu'r cais hwn"
};

const handler = async (req: Request, res: Response) => {
  const caseRef = req.params.caseRef as string;
  const application = (await findByCaseRef(caseRef)) ?? (await findById(caseRef));
  res.render("caseworker-case-view", { en, cy, application, caseRef });
};

export const GET = [requireRole("caseworker"), prismaClient(), handler];
