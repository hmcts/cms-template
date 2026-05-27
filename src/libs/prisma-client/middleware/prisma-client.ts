import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import type { CmsSession } from "#oidc";
import { type ScopedClient, withCase } from "../db-client.js";
import { type PrismaClient, prisma } from "../prisma.js";

declare module "express-serve-static-core" {
  interface Request {
    db?: ScopedClient;
  }
  interface Locals {
    unscopedDb: PrismaClient;
  }
}

/**
 * Attach the unscoped Prisma client to `app.locals.unscopedDb` for callers
 * outside the request lifecycle (healthcheck, cron, scripts). Per-request
 * code should use `prismaClient()` and read the scoped client from `req.db`.
 */
export function configurePrismaClient(app: Express): void {
  app.locals.unscopedDb = prisma;
}

/**
 * Wraps the request in `withCase()`. Must run after authentication so that
 * `req.user` is set, and after a route that exposes `caseRef` on
 * `req.params`. The case reference is resolved to its uuid via an
 * unscoped lookup; downstream RLS still enforces every read/write inside
 * `withCase`.
 *
 * Roles passed to the database are the union of the IDAM-derived user-type
 * role (uppercased, e.g. `CASEWORKER`) and the case roles cached on the
 * session (bracket-wrapped, e.g. `[CREATOR]`). The cache is populated by
 * `refreshAllCaseRoles()` at login and `refreshCaseRoles(req, caseId)`
 * after writes — see `libs/ccd-client/refresh-roles.ts`. This middleware
 * does not call RAS per request.
 *
 * See `docs/ACCESS_CONTROL.md` for the three-gate model.
 */
export function prismaClient(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const caseRefParam = req.params.caseRef;
    const caseRef = Array.isArray(caseRefParam) ? caseRefParam[0] : caseRefParam;
    const session = req.session as CmsSession;
    const user = session.user;

    if (!caseRef || !user) {
      return next();
    }

    const caseRow = await prisma.case.findUnique({ where: { reference: caseRef }, select: { id: true } });
    if (!caseRow) {
      return next();
    }

    const userTypeRole = user.userType.toUpperCase();
    const caseRoles = session.caseRoles?.[caseRow.id] ?? [];
    const roles = [userTypeRole, ...caseRoles];

    try {
      await withCase({ id: user.sub, roles }, caseRow.id, async (db) => {
        req.db = db;
        await new Promise<void>((resolve, reject) => {
          res.once("finish", () => resolve());
          res.once("close", () => resolve());
          res.once("error", (err) => reject(err));
          next();
        });
      });
    } catch (err) {
      next(err);
    }
  };
}
