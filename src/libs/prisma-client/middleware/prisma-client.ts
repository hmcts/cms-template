import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import type { AuthenticatedRequest } from "#oidc";
import { type ScopedClient, withCase } from "../db-client.js";
import type { CaseState } from "../prisma.js";
import { type PrismaClient, prisma } from "../prisma.js";

declare module "express-serve-static-core" {
  interface Locals {
    unscopedDb: PrismaClient;
  }
}

/**
 * Run a unit of DB work in an RLS-scoped transaction that commits when `fn`
 * returns — so a write is durable before the handler redirects/renders, rather
 * than at end-of-response. Group reads that must share one snapshot, and
 * read-then-write pairs that must be atomic, into a single call.
 */
export type DbTxRunner = <T>(fn: (db: ScopedClient) => Promise<T>) => Promise<T>;

/**
 * Attach the unscoped Prisma client to `app.locals.unscopedDb` for callers
 * outside the request lifecycle (healthcheck, cron, scripts). Per-request
 * code should use `prismaClient()` and run scoped work via `req.dbTx(...)`.
 */
export function configurePrismaClient(app: Express): void {
  app.locals.unscopedDb = prisma;
}

/**
 * Resolves the `:caseRef` route case ONCE and attaches everything the case
 * guards and handlers need to `req`: the RLS-scoped transaction runner
 * (`dbTx`), the local `caseId`, the human `caseRef`, the current
 * `caseState`, and the caller's `caseRoles` on this case. `requireRole` (case
 * roles) and `requireCaseState` then decide access off these fields without
 * re-querying — this middleware is the one place the case row is read.
 *
 * Must run after authentication (so `req.user` is set) and after a route that
 * exposes `caseRef` on `req.params`. On a route with no `:caseRef`, or when the
 * case isn't found, it no-ops (leaves the fields unset); the case guards treat
 * an unresolved case as 404.
 *
 * This does NOT open a transaction that spans the response. Each `dbTx(fn)`
 * call opens its own short `withCase` transaction and commits when `fn` returns
 * — before the handler renders or redirects — so a follow-up request never
 * races an uncommitted write and no connection is pinned across rendering.
 *
 * The DB role set is the union of the IDAM-derived user-type role (uppercased,
 * e.g. `CASEWORKER`) and the bracketed case roles cached on the session
 * (`refreshAllCaseRoles()` at login, `refreshCaseRoles()` after writes — see
 * `libs/ccd-client/refresh-roles.ts`). No RAS call per request.
 *
 * See `docs/ACCESS_CONTROL.md` for the three-gate model.
 */
export function prismaClient(): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const caseRefParam = req.params.caseRef;
    const caseRef = Array.isArray(caseRefParam) ? caseRefParam[0] : caseRefParam;
    const session = req.session;
    const user = session.user;

    if (!caseRef || !user) {
      return next();
    }

    // The one case read for the whole request. ccdView.ccdRef is how the
    // session case-role cache is keyed (RAS returns the CCD id, not our uuid).
    const caseRow = await prisma.case.findUnique({
      where: { reference: caseRef },
      select: { id: true, reference: true, state: true, ccdView: { select: { ccdRef: true } } }
    });
    if (!caseRow) {
      return next();
    }

    const userTypeRole = user.userType.toUpperCase();
    const ccdRef = caseRow.ccdView?.ccdRef;
    const caseRoles = ccdRef ? (session.caseRoles?.[ccdRef] ?? []) : [];

    // Gate 2b — the caller's case_party rows on this case. Service-owned, so
    // it's local truth (no RAS/network call, no session cache): one indexed
    // unscoped read, mirroring the reference→uuid lookup above. RLS still
    // enforces every read/write inside withCase(). See docs/ACCESS_CONTROL.md.
    const partyIds = (
      await prisma.caseParty.findMany({
        where: { caseId: caseRow.id, userId: user.uid },
        select: { id: true }
      })
    ).map((p) => p.id);

    const scoped = req as RequestWithScopedDb;
    scoped.caseId = caseRow.id;
    scoped.caseRef = caseRow.reference;
    scoped.caseState = caseRow.state;
    scoped.caseRoles = caseRoles;
    scoped.parties = partyIds;
    // `uid` (IDAM uuid), not `sub` (email in the simulator) — the audit trigger
    // casts app.user_id to uuid. Scope is fixed here; each caller decides its
    // own transaction boundary via dbTx(fn).
    scoped.dbTx = (fn) => withCase({ id: user.uid, roles: [userTypeRole, ...caseRoles], parties: partyIds }, caseRow.id, fn);

    next();
  };
}

/**
 * The request as seen once `prismaClient()` has resolved the case: the scoped
 * transaction runner plus the resolved case fields. Type guards and page
 * handlers against this once mounted after `prismaClient()` in the guard array.
 * Not compiler-verified against the array itself — see `AuthenticatedRequest`.
 */
export interface RequestWithScopedDb extends AuthenticatedRequest {
  dbTx: DbTxRunner;
  caseId: string;
  caseRef: string;
  caseState: CaseState;
  caseRoles: string[];
  // The caller's case_party row ids on this case (gate 2b). Passed into
  // withCase as app.party_ids and consumed by @row-party policies.
  parties: string[];
}
