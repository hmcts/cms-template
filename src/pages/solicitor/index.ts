import type { Request, Response } from "express";
import { listSubmittedBy } from "../../libs/developer-application/service.js";
import { requireRole } from "../../middleware/require-role.js";
import type { CmsSession } from "../../middleware/session-user.js";

const en = {
  title: "Your candidates",
  intro: "Applications you've submitted on behalf of candidates.",
  newApplication: "Start a new application",
  empty: "You haven't submitted any applications yet."
};

const cy = {
  title: "Eich ymgeiswyr",
  intro: "Ceisiadau rydych wedi'u cyflwyno ar ran ymgeiswyr.",
  newApplication: "Dechrau cais newydd",
  empty: "Nid ydych wedi cyflwyno unrhyw geisiadau eto."
};

const handler = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const cases = await fetchCases(session);
  res.render("solicitor-case-list", { en, cy, cases });
};

export const GET = [requireRole("solicitor"), handler];

async function fetchCases(session: CmsSession) {
  // TODO(ticket 9/10): rebuild against the new schema via `withCase()` / `req.db`.
  if (!session.user) return [];
  const rows = await listSubmittedBy(session.user.sub);
  return rows.map((row) => ({
    caseRef: row.caseRef ?? row.id,
    state: row.state,
    applicantName: row.applicantName ?? "Unknown",
    applicantEmail: row.applicantEmail ?? "",
    dateSubmitted: row.updatedAt.toISOString().slice(0, 10)
  }));
}
