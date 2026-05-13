import type { Request, Response } from "express";
import * as ccdClient from "../../services/ccd-client.js";
import { listSubmittedBy } from "../../services/developer-application-service.js";
import type { CmsSession } from "../../services/session.js";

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

export const GET = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const cases = await fetchCases(session);
  res.render("solicitor-case-list", { en, cy, cases });
};

async function fetchCases(session: CmsSession) {
  try {
    return await ccdClient.searchCases({ caseTypeId: "CMS", orgId: session.user?.orgId });
  } catch {
    if (!session.user) return [];
    const rows = await listSubmittedBy(session.user.id);
    return rows.map((row) => ({
      caseRef: row.caseRef ?? row.id,
      state: row.state,
      applicantName: row.applicantName ?? "Unknown",
      applicantEmail: row.applicantEmail ?? "",
      dateSubmitted: row.updatedAt.toISOString().slice(0, 10)
    }));
  }
}
