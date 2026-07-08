import config from "config";
import { ccdRequest } from "./http.js";

interface RasAssignment {
  roleName: string;
  attributes?: { caseId?: string };
}

interface RasResponse {
  roleAssignmentResponse: RasAssignment[];
}

/**
 * Read the case-roles a user holds. Two overloads:
 *
 *   resolveRolesForCase(token, userId)
 *     → returns ALL of the user's live CASE-type assignments, indexed
 *       by caseId. Used at login to populate the session cache.
 *
 *   resolveRolesForCase(token, userId, caseId)
 *     → returns the bracketed role names the user holds on that
 *       specific case. Used after createCase / assignCaseRole to
 *       refresh just one entry of the session cache.
 *
 * Returns bracket-wrapped strings (`[CREATOR]`, `[SPONSOR_1]`, …);
 * the database treats them as opaque strings per ACCESS_CONTROL.md.
 *
 * `accessToken` is the IDAM bearer the request is made under. For
 * login-time lookups (no caseId) this is the user's own token. For
 * write-time refreshes it can be the system-user token.
 */
export async function resolveRolesForCase(accessToken: string, userId: string): Promise<Record<string, string[]>>;
export async function resolveRolesForCase(accessToken: string, userId: string, caseId: string): Promise<string[]>;
export async function resolveRolesForCase(accessToken: string, userId: string, caseId?: string): Promise<Record<string, string[]> | string[]> {
  const rasUrl = config.get<string>("ras.url");

  const body: Record<string, unknown> = {
    actorId: [userId],
    roleType: ["CASE"]
  };
  if (caseId) {
    body.attributes = { caseId: [caseId] };
  }

  // V1 query: consumes plain application/json, produces v1 SERVICE mime
  // (apps/am/am-role-assignment-service QueryAssignmentController.java).
  const acceptMime = "application/vnd.uk.gov.hmcts.role-assignment-service.post-assignment-query-request+json;charset=UTF-8;version=1.0";
  const resp = await ccdRequest<RasResponse>(`${rasUrl}/am/role-assignments/query`, {
    method: "POST",
    userAccessToken: accessToken,
    accept: acceptMime,
    contentType: "application/json",
    body: JSON.stringify(body)
  });

  // The query endpoint only returns LIVE assignments; no status filter
  // needed (and the response doesn't actually carry a status field on
  // LIVE rows — the resolver was previously filtering everything out).
  const assignments = resp?.roleAssignmentResponse ?? [];

  if (caseId) {
    return assignments.filter((a) => a.attributes?.caseId === caseId).map((a) => a.roleName);
  }

  const byCase: Record<string, string[]> = {};
  for (const a of assignments) {
    const c = a.attributes?.caseId;
    if (!c) {
      continue;
    }
    if (!byCase[c]) {
      byCase[c] = [];
    }
    byCase[c].push(a.roleName);
  }
  return byCase;
}
