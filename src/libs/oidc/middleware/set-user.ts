import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { CmsUser } from "../session-user.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: CmsUser;
  }
}

/**
 * Copy the persisted session user onto `req.user` so handlers and guards
 * have a single typed read site for identity. No DB call, no I/O — runs on
 * every request after the session middleware.
 */
export function setUser(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.session.user) {
      req.user = req.session.user;
    }
    next();
  };
}
