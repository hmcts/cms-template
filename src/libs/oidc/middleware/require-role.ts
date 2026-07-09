import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { CaseScopedRequest, UserType } from "../session-user.js";

/**
 * Page-level guard covering gates 1 (user type) and, optionally, 2 (case role).
 *
 * - Anonymous → redirect to /login with the original URL as returnTo.
 * - Authenticated but wrong user type → 403 `_errors/forbidden`.
 * - When `caseRoles` is given, the caller must also hold one of those bracketed
 *   case roles (e.g. `[SPONSOR_1]`) on the current case. This reads
 *   `req.caseRoles`, which `prismaClient()` resolves from the session cache —
 *   so a case-role guard MUST mount AFTER `prismaClient()` (not first). An
 *   unresolved case → 404; no matching case role → 403.
 *
 * User-type-only guards (no `caseRoles`) mount first, as before.
 */
export function requireRole(userTypes: UserType | UserType[], caseRoles?: string[]): RequestHandler {
  const allowedTypes = Array.isArray(userTypes) ? userTypes : [userTypes];

  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      const params = new URLSearchParams({ returnTo: req.originalUrl });
      return res.redirect(302, `/login?${params.toString()}`);
    }

    if (!allowedTypes.includes(req.user.userType)) {
      return res.status(403).render("_errors/forbidden", forbiddenLocals);
    }

    if (caseRoles) {
      // caseRoles set by prismaClient() upstream (undefined if the case wasn't
      // resolved). Bracketed grants like [SPONSOR_1] — see docs/ACCESS_CONTROL.md.
      const held = (req as CaseScopedRequest).caseRoles;
      if (!held) {
        return res.status(404).end();
      }
      if (!held.some((r) => caseRoles.includes(r))) {
        return res.status(403).render("_errors/forbidden", forbiddenLocals);
      }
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
