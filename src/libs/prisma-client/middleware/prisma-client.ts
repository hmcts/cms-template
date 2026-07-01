import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import type { CmsSession } from "#oidc";
import { type ScopedClient, withCase } from "../db-client.js";
import { type PrismaClient, prisma } from "../prisma.js";

declare module "express-serve-static-core" {
  interface Request {
    db?: ScopedClient;
    // The resolved local Case.id (uuid) for the :caseRef in the route.
    // Set alongside req.db by prismaClient(); lets handlers issue targeted
    // writes (`where: { caseId }`) instead of relying on RLS + updateMany.
    caseId?: string;
  }
  interface Locals {
    unscopedDb: PrismaClient;
  }
}

/**
 * Narrow `req.db` / `req.caseId` to non-null. Safe to call in any handler
 * mounted after `prismaClient()` on a `:caseRef` route — the guard chain
 * (requireRole → prismaClient → requireCaseState) guarantees both are set by
 * the time a page handler runs. Throws otherwise (a routing/wiring bug).
 */
export function scopedDb(req: Request): { db: ScopedClient; caseId: string } {
  if (!req.db || !req.caseId) {
    throw new Error("scopedDb() requires prismaClient() to have run on a :caseRef route");
  }
  return { db: req.db, caseId: req.caseId };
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

    // The case-role cache is keyed by CCD id (what RAS returns as the
    // assignment's caseId attribute), so resolve the local case's ccdRef to
    // read it — the local Case.id uuid would never match.
    const caseRow = await prisma.case.findUnique({
      where: { reference: caseRef },
      select: { id: true, ccdView: { select: { ccdRef: true } } }
    });
    if (!caseRow) {
      return next();
    }

    const userTypeRole = user.userType.toUpperCase();
    const ccdRef = caseRow.ccdView?.ccdRef;
    const caseRoles = ccdRef ? (session.caseRoles?.[ccdRef] ?? []) : [];
    const roles = [userTypeRole, ...caseRoles];

    // `uid` (IDAM uuid), not `sub` (email in the simulator) — the audit
    // trigger casts app.user_id to uuid.
    try {
      await withCase({ id: user.uid, roles }, caseRow.id, async (db) => {
        req.db = db;
        req.caseId = caseRow.id;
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
