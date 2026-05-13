import type { NextFunction, Request, Response } from "express";
import type { CmsSession, CmsUser } from "../services/session.js";

const STUB_USERS: Record<string, CmsUser> = {
  "citizen@dev.local": { id: "u-citizen-1", email: "citizen@dev.local", name: "Alex Citizen", role: "citizen" },
  "recruiter@dev.local": {
    id: "u-recruiter-1",
    email: "recruiter@dev.local",
    name: "Riley Recruiter",
    role: "caseworker-cms-solicitor",
    orgId: "ORG-DTSSE-PARTNERS"
  },
  "hr@dev.local": { id: "u-hr-1", email: "hr@dev.local", name: "Harper Reviewer", role: "caseworker-cms" }
};

export function stubUserMiddleware() {
  return (req: Request, _res: Response, next: NextFunction) => {
    const session = req.session as CmsSession;
    const asEmail = typeof req.query.signin === "string" ? req.query.signin : undefined;

    if (asEmail && STUB_USERS[asEmail]) {
      session.user = STUB_USERS[asEmail];
    }

    if (!session.user) {
      const inferred = inferFromPath(req.path);
      if (inferred) session.user = STUB_USERS[inferred];
    }

    next();
  };
}

function inferFromPath(pathname: string): string | undefined {
  if (pathname.startsWith("/caseworker")) return "hr@dev.local";
  if (pathname.startsWith("/solicitor")) return "recruiter@dev.local";
  if (pathname.startsWith("/apply-to-join-hmcts")) return "citizen@dev.local";
  return undefined;
}
