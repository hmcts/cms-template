import type { Request } from "express";
import type { Session } from "express-session";

// Promise wrapper over express-session's callback-based save(). Rejects on
// error, which reaches the global errorHandler when awaited in a handler.
export function saveSession(session: Session): Promise<void> {
  return new Promise((resolve, reject) => {
    session.save((err) => (err ? reject(err) : resolve()));
  });
}

// Augment express-session so `req.session` carries the CMS fields directly —
// no per-site `as CmsSession` cast needed to read or write them.
declare module "express-session" {
  interface SessionData {
    user?: CmsUser;
    returnTo?: string;
    // OIDC handshake state — written by /login, consumed (and cleared)
    // by /oauth2-callback.
    oidcCodeVerifier?: string;
    oidcNonce?: string;
    // Case-role cache, indexed by CCD case uuid. Populated at login by
    // refreshAllCaseRoles() and after writes by refreshCaseRoles().
    // Read by prismaClient() — no RAS call per request.
    caseRoles?: Record<string, string[]>;
  }
}

export function deriveUserType(idamRoles: string[]): UserType {
  if (idamRoles.includes("caseworker-cms-solicitor")) {
    return "solicitor";
  }
  if (idamRoles.includes("caseworker-cms")) {
    return "caseworker";
  }
  if (idamRoles.includes("citizen")) {
    return "citizen";
  }
  throw new Error(`Unsupported IDAM role list: ${JSON.stringify(idamRoles)}`);
}

export type UserType = "citizen" | "solicitor" | "caseworker";

export interface CmsUser {
  sub: string;
  // IDAM uid — a real uuid. The simulator issues the email as `sub` but a
  // uuid as `uid`; Postgres audit (`app.user_id::uuid`), CCD and RAS all
  // key on this uuid, so case-access identity uses `uid`, not `sub`.
  // `sub` remains the XUI expected_sub contract (see xui-bridge).
  uid: string;
  email: string;
  name: string;
  userType: UserType;
  idamRoles: string[];
  accessToken: string;
  idToken: string;
  refreshToken: string;
  orgId?: string;
}

/**
 * `req.user` narrowed to non-optional. Type page handlers against this (or
 * `RequestWithDb`/`RequestWithCaseState` from `#prisma-client`) once mounted
 * after `requireRole()` in the guard array, so `req.user` reads without an
 * `undefined` check. This narrowing isn't verified by the compiler — it
 * documents the guard-array contract; getting the array right is still on
 * the developer, same as ordering `requireRole` before `prismaClient` today.
 */
export interface AuthenticatedRequest extends Request {
  user: CmsUser;
}

/**
 * The subset of a `prismaClient()`-resolved request that `requireRole` reads
 * for a case-role check. Declared structurally here (not imported from
 * `#prisma-client`) to avoid a circular dependency — `#prisma-client` already
 * imports this module. `caseRoles` is undefined when the case wasn't resolved.
 */
export interface CaseScopedRequest extends Request {
  caseRoles?: string[];
}
