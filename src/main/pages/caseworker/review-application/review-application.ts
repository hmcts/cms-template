import type { Request, Response } from "express";
import { findByCaseRef, findById, recordDecision } from "../../../services/developer-application-service.js";
import { reviewDecisionSchema, zodErrorsToFieldErrors } from "../../../services/developer-application-validation.js";

const en = {
  title: "Review application",
  reviewerNotesLabel: "Notes to share with the applicant",
  reviewerDecisionLabel: "What's your decision?",
  approve: "Approve",
  reject: "Reject",
  notFound: "We couldn't find that case."
};

const cy = {
  title: "Adolygu cais",
  reviewerNotesLabel: "Nodiadau i'w rhannu â'r ymgeisydd",
  reviewerDecisionLabel: "Beth yw'ch penderfyniad?",
  approve: "Cymeradwyo",
  reject: "Gwrthod",
  notFound: "Ni allem ddod o hyd i'r achos hwnnw."
};

export const GET = async (req: Request, res: Response) => {
  const caseRef = typeof req.query.caseRef === "string" ? req.query.caseRef : "";
  const application = caseRef ? ((await findByCaseRef(caseRef)) ?? (await findById(caseRef))) : null;
  res.render("caseworker-review", { en, cy, application });
};

export const POST = async (req: Request, res: Response) => {
  const caseRef = typeof req.query.caseRef === "string" ? req.query.caseRef : "";
  const application = caseRef ? ((await findByCaseRef(caseRef)) ?? (await findById(caseRef))) : null;

  if (!application) {
    return res.render("caseworker-review", { en, cy, application: null });
  }

  const result = reviewDecisionSchema.safeParse(req.body);
  if (!result.success) {
    const errors = zodErrorsToFieldErrors(result.error);
    return res.render("caseworker-review", { en, cy, application, data: req.body, errors: errors.fields, errorSummary: errors.summary });
  }

  await recordDecision(application.id, result.data.reviewerDecision, result.data.reviewerNotes);
  res.redirect("/caseworker");
};
