import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import type { CmsSession } from "../libs/oidc/index.js";
import { type ScopedClient, withCase } from "../libs/prisma-client/db-client.js";
import { type PrismaClient, prisma } from "../libs/prisma-client/prisma.js";
import { resolveRolesForCase } from "../libs/role-assignment-service/role-resolver.js";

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
 * `req.user?.sub` is set, and after a route that exposes `caseRef` on
 * `req.params`. The case reference is resolved to its uuid via an
 * unscoped lookup; downstream RLS still enforces every read/write inside
 * `withCase`.
 */
export function prismaClient(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const caseRefParam = req.params.caseRef;
    const caseRef = Array.isArray(caseRefParam) ? caseRefParam[0] : caseRefParam;
    const session = req.session as CmsSession;
    const userId = session.user?.sub;

    if (!caseRef || !userId) {
      return next();
    }

    const caseRow = await prisma.case.findUnique({ where: { reference: caseRef }, select: { id: true } });
    if (!caseRow) {
      return next();
    }

    const roles = await resolveRolesForCase(userId, caseRow.id);

    try {
      await withCase({ id: userId, roles }, caseRow.id, async (db) => {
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
