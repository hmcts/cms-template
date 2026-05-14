import type { Request, Response } from "express";
import { listForState } from "../../libs/developer-application/service.js";

const en = {
  title: "Applications awaiting review",
  intro: "Applications that have been submitted and need a decision.",
  empty: "There are no applications waiting for review."
};

const cy = {
  title: "Ceisiadau yn aros am adolygiad",
  intro: "Ceisiadau sydd wedi'u cyflwyno ac yn aros am benderfyniad.",
  empty: "Nid oes ceisiadau yn aros am adolygiad."
};

export const GET = async (_req: Request, res: Response) => {
  const cases = await fetchCases();
  res.render("index", { en, cy, cases });
};

async function fetchCases() {
  // TODO(ticket 11): rebuild against the new schema via `withCase()` / `req.db`.
  const rows = await listForState("Submitted");
  return rows.map((row) => ({
    caseRef: row.caseRef ?? row.id,
    state: row.state,
    applicantName: row.applicantName ?? "Unknown",
    applicantEmail: row.applicantEmail ?? "",
    dateSubmitted: row.updatedAt.toISOString().slice(0, 10)
  }));
}
