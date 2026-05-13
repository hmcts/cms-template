import type { Request, Response } from "express";
import { findByCaseRef, findById } from "../../../../services/developer-application-service.js";

const en = {
  title: "Application detail",
  notFound: "We couldn't find a case with that reference.",
  state: "Status",
  applicantName: "Applicant",
  applicantEmail: "Email",
  githubUsername: "GitHub",
  location: "Location",
  experience: "Years of experience",
  primaryLanguage: "Primary language",
  frameworks: "Frameworks",
  motivation: "Motivation",
  reviewerNotes: "Reviewer notes",
  reviewerDecision: "Decision"
};

const cy = {
  title: "Manylion y cais",
  notFound: "Ni allem ddod o hyd i achos gyda'r cyfeirnod hwnnw.",
  state: "Statws",
  applicantName: "Ymgeisydd",
  applicantEmail: "E-bost",
  githubUsername: "GitHub",
  location: "Lleoliad",
  experience: "Blynyddoedd o brofiad",
  primaryLanguage: "Prif iaith",
  frameworks: "Fframweithiau",
  motivation: "Cymhelliant",
  reviewerNotes: "Nodiadau'r adolygwr",
  reviewerDecision: "Penderfyniad"
};

export const GET = async (req: Request, res: Response) => {
  const caseRef = req.params.caseRef as string;
  const application = (await findByCaseRef(caseRef)) ?? (await findById(caseRef));
  res.render("solicitor-case-view", { en, cy, application });
};
