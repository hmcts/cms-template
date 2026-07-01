import config from "config";
import { getSystemUserToken } from "#oidc";
import { ccdRequest } from "./http.js";

/**
 * Assign a CCD case role (`[SPONSOR_1]`, `[SPONSOR_2]`, …) to a user on
 * a case via CCD data-store's `POST /case-users` endpoint.
 *
 * Why go through CCD rather than RAS directly:
 * RAS's Drools rules only approve case-role *writes* from the S2S
 * identities `ccd_data` and `aac_manage_case_assignment` — a direct
 * POST from `cms_template` is rejected (422). CCD's /case-users
 * endpoint forwards to RAS using CCD's own `ccd_data` identity, which
 * the rules accept. This is the same path AAC and XUI use.
 *
 * CCD gates /case-users on its own S2S allow-list
 * (`CCD_S2S_AUTHORISED_SERVICES_CASE_USER_ROLES`); `cms_template` must
 * be in it (set in docker-compose locally / env config in AAT).
 *
 * `[CREATOR]` is NOT assigned here — CCD auto-assigns it to the case
 * owner at createCase time.
 *
 * The IDAM token is the system user's: a citizen acting as creator
 * can't assign roles to a third-party sponsor.
 *
 * Idempotent on CCD's side: it filters out already-existing (case,
 * user, role) assignments before forwarding to RAS.
 */
export async function assignCaseRole(userId: string, caseId: string, role: string): Promise<void> {
  const dataStoreUrl = config.get<string>("ccd.dataStoreUrl");
  const accessToken = await getSystemUserToken();

  await ccdRequest(`${dataStoreUrl}/case-users`, {
    method: "POST",
    userAccessToken: accessToken,
    body: JSON.stringify({
      case_users: [{ case_id: caseId, user_id: userId, case_role: role }]
    })
  });
}
