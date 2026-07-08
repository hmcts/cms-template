import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { CaseState } from "../prisma.js";
import type { RequestWithDb } from "./prisma-client.js";

/**
 * Page-level guard. Must mount AFTER `prismaClient()` — relies on
 * `req.db` for an RLS-scoped read of the case. Looks the case up by
 * `:caseRef`, 404s if not visible, 409-renders if the case state is not
 * in the allowed list. Sets `req.caseRef` / `req.caseState` for downstream
 * handlers typed against `RequestWithCaseState`, so they don't need to
 * re-read `req.params.caseRef` or re-query the case row.
 */
export function requireCaseState(...states: CaseState[]): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.db) {
      return next(new Error("requireCaseState must run after prismaClient()"));
    }

    const caseRef = readCaseRef(req);
    if (!caseRef) {
      return res.status(404).end();
    }

    const row = await req.db.case.findUnique({ where: { reference: caseRef }, select: { state: true, reference: true } });
    if (!row) {
      return res.status(404).end();
    }

    if (!states.includes(row.state)) {
      return res.status(409).render("_errors/case-state-locked", {
        en: { ...lockedLocalsEn, currentState: row.state, requiredStates: states.join(", ") },
        cy: { ...lockedLocalsCy, currentState: row.state, requiredStates: states.join(", ") }
      });
    }

    req.caseRef = row.reference;
    req.caseState = row.state;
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

function readCaseRef(req: Request): string | undefined {
  const raw = req.params.caseRef;
  if (typeof raw === "string") {
    return raw;
  }
  if (Array.isArray(raw) && raw.length > 0) {
    return raw[0];
  }
  return undefined;
}

declare module "express-serve-static-core" {
  interface Request {
    // The case reference read off `req.params.caseRef` and confirmed to
    // exist by requireCaseState — set alongside caseState so handlers
    // don't need to re-read req.params or re-query the case row for it.
    caseRef?: string;
    caseState?: CaseState;
  }
}

/**
 * `req.caseRef` / `req.caseState` narrowed to non-optional, on top of
 * `RequestWithDb`. Type page handlers against this once mounted after
 * `requireCaseState(...)` — the narrowest and most common tier for a
 * guarded page handler.
 */
export interface RequestWithCaseState extends RequestWithDb {
  caseRef: string;
  caseState: CaseState;
}
