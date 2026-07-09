import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { CaseState } from "../prisma.js";
import type { RequestWithScopedDb } from "./prisma-client.js";

/**
 * Page-level guard. Must mount AFTER `prismaClient()`, which resolves the case
 * once and sets `req.caseState`. Reads that field — no DB query. 404s when the
 * case wasn't resolved (missing/not visible), 409-renders when its state isn't
 * in the allowed list.
 */
export function requireCaseState(...states: CaseState[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    // caseState is set by prismaClient() upstream — same guard-array contract
    // as req.user (see AuthenticatedRequest); not compiler-checked here.
    const { caseState } = req as RequestWithScopedDb;
    if (!caseState) {
      return res.status(404).end();
    }

    if (!states.includes(caseState)) {
      return res.status(409).render("_errors/case-state-locked", {
        en: { ...lockedLocalsEn, currentState: caseState, requiredStates: states.join(", ") },
        cy: { ...lockedLocalsCy, currentState: caseState, requiredStates: states.join(", ") }
      });
    }

    next();
  };
}

const lockedLocalsEn = {
  title: "This case cannot be changed right now",
  intro: "You can only continue this action when the case is in one of these states:",
  currentLabel: "Current state",
  back: "Return to start"
};

const lockedLocalsCy = {
  title: "Ni ellir newid yr achos hwn ar hyn o bryd",
  intro: "Gallwch barhau dim ond pan fydd yr achos yn un o'r cyflyrau hyn:",
  currentLabel: "Cyflwr presennol",
  back: "Dychwelyd i'r dudalen ddechrau"
};

/**
 * Alias for the request once `prismaClient()` + `requireCaseState(...)` have
 * run: the resolved case fields (`caseRef`, `caseState`, `caseRoles`, `caseId`)
 * plus `dbTx` are all present. Page handlers type against this.
 */
export type RequestWithCaseState = RequestWithScopedDb;
