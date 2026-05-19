import type { Request, Response } from "express";
import { findByCaseRef, findById, recordDecision } from "../../../libs/developer-application/service.js";
import { reviewDecisionSchema, zodErrorsToFieldErrors } from "../../../libs/developer-application/validation.js";
import { requireRole } from "../../../middleware/require-role.js";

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

const getHandler = async (req: Request, res: Response) => {
  const caseRef = typeof req.query.caseRef === "string" ? req.query.caseRef : "";
  const application = caseRef ? ((await findByCaseRef(caseRef)) ?? (await findById(caseRef))) : null;
  res.render("caseworker-review", { en, cy, application });
};

const postHandler = async (req: Request, res: Response) => {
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

// requireCaseState is not mounted here yet — caseRef lives in the query
// string, not the route segment. Ticket 12 reworks this page onto the new
// schema with a :caseRef path segment, at which point the case-state guard
// goes in alongside prismaClient().
const guards = [requireRole("caseworker")];
export const GET = [...guards, getHandler];
export const POST = [...guards, postHandler];
