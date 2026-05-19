import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { type ScopedClient, withCase } from "../libs/prisma-client/db-client.js";
import { type PrismaClient, prisma } from "../libs/prisma-client/prisma.js";
import { resolveRolesForCase } from "../libs/role-assignment-service/role-resolver.js";
import type { CmsSession } from "./session-user.js";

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
 * `req.session.user?.sub` is set, and after a route that exposes `caseId` on
 * `req.params`.
 *
 * Not mounted in app.ts yet — there are no routes consuming `req.db`
 * until tickets 6+. Importable from page handlers when needed.
 */
export function prismaClient(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const caseIdParam = req.params.caseId;
    const caseId = Array.isArray(caseIdParam) ? caseIdParam[0] : caseIdParam;
    const session = req.session as CmsSession;
    const userId = session.user?.sub;

    if (!caseId || !userId) {
      return next();
    }

    const roles = await resolveRolesForCase(userId, caseId);

    try {
      await withCase({ id: userId, roles }, caseId, async (db) => {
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
