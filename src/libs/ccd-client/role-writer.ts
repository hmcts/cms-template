import { randomUUID } from "node:crypto";
import config from "config";
import { getSystemUserToken } from "#oidc";
import { ccdRequest } from "./http.js";

/**
 * Create a case-role assignment in RAS. Used by ticket 8 (citizen
 * sponsor-selection) to assign `[SPONSOR_1]` / `[SPONSOR_2]` to chosen
 * sponsor accounts, and potentially by other tickets for caseworker
 * triggering.
 *
 * The IDAM token is the system user's — a citizen acting as creator
 * can't elevate-assign roles to a third-party sponsor (RAS denies it).
 * The system user's identity becomes the `assignerId` on the new
 * assignment for audit purposes.
 *
 * Idempotency: `replaceExisting: false` means RAS will reject a second
 * call with the same actor + case + role triple. Callers wanting
 * upsert semantics should query first or set `replaceExisting: true`
 * (not exposed here; do it explicitly in the caller).
 */
export async function assignCaseRole(actorId: string, caseId: string, role: string): Promise<void> {
  const rasUrl = config.get<string>("ras.url");
  const caseTypeId = config.get<string>("ccd.caseTypeId");
  const jurisdictionId = config.get<string>("ccd.jurisdictionId");
  const systemUserSub = config.get<string>("idam.systemUserSub");

  const accessToken = await getSystemUserToken();

  await ccdRequest(`${rasUrl}/am/role-assignments`, {
    method: "POST",
    userAccessToken: accessToken,
    body: JSON.stringify({
      roleRequest: {
        assignerId: systemUserSub,
        process: "cms-template",
        reference: randomUUID(),
        replaceExisting: false
      },
      requestedRoles: [
        {
          actorIdType: "IDAM",
          actorId,
          roleType: "CASE",
          roleName: role,
          grantType: "SPECIFIC",
          classification: "PUBLIC",
          readOnly: false,
          attributes: { caseId, jurisdiction: jurisdictionId, caseType: caseTypeId }
        }
      ]
    })
  });
}
