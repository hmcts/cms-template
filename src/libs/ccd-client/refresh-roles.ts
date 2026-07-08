import type { Request } from "express";
import type { CmsSession } from "#oidc";
import { resolveRolesForCase } from "./role-resolver.js";

/**
 * Refresh the case-role cache for every case the user holds an
 * assignment on. Called once at login (from /oauth2-callback) after
 * the session.user has been populated.
 *
 * Persists the result on `req.session.caseRoles` and awaits
 * `session.save()` so the cache survives the response.
 */
export async function refreshAllCaseRoles(req: Request): Promise<void> {
  const session = req.session as CmsSession;
  const user = session.user;
  if (!user) {
    return;
  }

  const byCase = await resolveRolesForCase(user.accessToken, user.uid);
  session.caseRoles = byCase;
  await saveSession(session);
}

/**
 * Refresh the cache for a single case. Called after writes that affect
 * the current user's roles on that case — typically `createCase` (the
 * user becomes [CREATOR]) and any future calls that grant the current
 * user a new role on a case.
 *
 * Assignments granted to *other* users (e.g. `assignCaseRole` for a
 * sponsor) don't need to refresh the current session — the affected
 * sponsor picks the new role up on their next login.
 */
export async function refreshCaseRoles(req: Request, caseId: string): Promise<void> {
  const session = req.session as CmsSession;
  const user = session.user;
  if (!user) {
    return;
  }

  const roles = await resolveRolesForCase(user.accessToken, user.uid, caseId);
  session.caseRoles = { ...(session.caseRoles ?? {}), [caseId]: roles };
  await saveSession(session);
}

function saveSession(session: CmsSession): Promise<void> {
  return new Promise((resolve, reject) => {
    session.save((err) => (err ? reject(err) : resolve()));
  });
}
