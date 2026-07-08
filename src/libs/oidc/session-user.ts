import type { Request } from "express";
import type { Session } from "express-session";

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

export interface CmsSession extends Session {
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
