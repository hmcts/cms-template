import type { Request, Response } from "express";
import { requireRole } from "#oidc";
import { cy, en } from "./index.i18n.js";

const getHandler = (req: Request, res: Response) => {
  const caseRef = String(req.params.caseRef);
  const eventId = String(req.params.eventId);
  const userType = req.user?.userType ?? "solicitor";

  switch (eventId) {
    case "ext:reviewApplication":
      return res.redirect(302, `/caseworker/case/${caseRef}/review-application`);
    case "ext:viewCase":
      return res.redirect(302, `/${userType}/case/${caseRef}`);
    default:
      return res.status(404).render("_errors/unknown-event", { en, cy, eventId });
  }
};

export const GET = [requireRole("solicitor", "caseworker"), getHandler];
