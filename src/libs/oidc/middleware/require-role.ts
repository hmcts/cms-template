import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { UserType } from "../session-user.js";

/**
 * Page-level guard. Mount as the first entry in a handler's middleware
 * array. Anonymous → redirect to /auth/login with the original URL as
 * returnTo. Authenticated but wrong type → 403 with errors/forbidden.njk.
 */
export function requireRole(...allowed: UserType[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      const params = new URLSearchParams({ returnTo: req.originalUrl });
      return res.redirect(302, `/auth/login?${params.toString()}`);
    }

    if (!allowed.includes(req.user.userType)) {
      return res.status(403).render("errors/forbidden", forbiddenLocals);
    }

    next();
  };
}

const forbiddenLocals = {
  en: {
    title: "You do not have permission to view this page",
    back: "Return to start",
    signOut: "Sign out"
  },
  cy: {
    title: "Nid oes gennych ganiatâd i weld y dudalen hon",
    back: "Dychwelyd i'r dudalen ddechrau",
    signOut: "Allgofnodi"
  }
};
