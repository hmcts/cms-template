import { randomUUID } from "node:crypto";
import config from "config";
import { getSystemUserToken } from "#oidc";
import { ccdRequest } from "./http.js";

let cachedSystemUserId: string | undefined;

async function getSystemUserId(accessToken: string): Promise<string> {
  if (cachedSystemUserId) return cachedSystemUserId;
  const issuer = config.get<string>("idam.issuer");
  const resp = await fetch(`${issuer}/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!resp.ok) {
    throw new Error(`IDAM userinfo failed: ${resp.status} ${await resp.text()}`);
  }
  const { uid } = (await resp.json()) as { uid?: string };
  if (!uid) throw new Error("IDAM userinfo missing uid claim");
  cachedSystemUserId = uid;
  return uid;
}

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
  const accessToken = await getSystemUserToken();
  // RAS requires assignerId to be a UUID. The sub claim in the simulator's
  // JWT is the email (real IDAM uses a UUID, but we can't depend on that —
  // /userinfo's `uid` is always the canonical IDAM user id).
  const assignerId = await getSystemUserId(accessToken);

  // RAS create-assignments: produces the v1 SERVICE mime, consumes plain
  // application/json (apps/am/am-role-assignment-service ...
  // CreateAssignmentController#PostMapping).
  const acceptMime = "application/vnd.uk.gov.hmcts.role-assignment-service.create-assignments+json;charset=UTF-8;version=1.0";
  await ccdRequest(`${rasUrl}/am/role-assignments`, {
    method: "POST",
    userAccessToken: accessToken,
    accept: acceptMime,
    contentType: "application/json",
    body: JSON.stringify({
      roleRequest: {
        assignerId,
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
