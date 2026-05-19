import type { Request, Response } from "express";
import { requireRole } from "../../../../../middleware/require-role.js";

const en = {
  title: "We don't recognise this action",
  intro: "We received an unknown event identifier from XUI:",
  back: "Return to start"
};

const cy = {
  title: "Nid ydym yn adnabod y weithred hon",
  intro: "Cawsom enw digwyddiad anhysbys gan XUI:",
  back: "Dychwelyd i'r dudalen ddechrau"
};

const handler = (req: Request, res: Response) => {
  const caseRef = String(req.params.caseRef);
  const eventId = String(req.params.eventId);
  const userType = req.user?.userType ?? "solicitor";

  switch (eventId) {
    case "ext:reviewApplication":
      return res.redirect(302, `/caseworker/case/${caseRef}/review-application`);
    case "ext:viewCase":
      return res.redirect(302, `/${userType}/case/${caseRef}`);
    default:
      return res.status(404).render("errors/unknown-event", { en, cy, eventId });
  }
};

export const GET = [requireRole("solicitor", "caseworker"), handler];
