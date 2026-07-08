import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CmsUser } from "#oidc";

// Integration smoke for libs/ccd-client/ against the local stack
// (yarn deps:up + ./scripts/import-ccd-definition.sh).
//
// Verified end-to-end:
//   1. createCase + submitEvent against ccd-data-store-api (:4452).
//   2. CCD's ccd_data S2S auto-assigns [CREATOR] to the case owner —
//      resolveRolesForCase via RAS (:4096) sees the role.
//   3. assignCaseRole writes [SPONSOR_1] via direct Postgres insert
//      (bypassing RAS's Drools layer, which rejects non-ccd_data writes).
//      The sponsor's resolveRolesForCase sees the role afterwards.

const CCD_URL = process.env.CCD_DATA_STORE_URL ?? "http://localhost:4452";
const RAS_URL = process.env.RAS_URL ?? "http://localhost:4096";
const IDAM_URL = process.env.IDAM_URL ?? "http://localhost:5062";

const CITIZEN = { email: "test-citizen@dev.local", roles: ["citizen"] };
const SPONSOR = { email: "test-sponsor@dev.local", roles: ["citizen"] };

async function seedUser(email: string, roles: string[], password = "password"): Promise<string> {
  const resp = await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      forename: "Test",
      surname: "User",
      password,
      roles: roles.map((code) => ({ code }))
    })
  });
  if (!resp.ok && resp.status !== 409) {
    throw new Error(`Seed user ${email} failed: ${resp.status} ${await resp.text()}`);
  }
  const json = (await resp.json()) as { uuid?: string; uid?: string; id?: string };
  return json.uuid ?? json.uid ?? json.id ?? "";
}

async function tokenFor(email: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "password",
    client_id: "cms-template",
    client_secret: "cms-template-idam-secret",
    username: email,
    password: "password",
    scope: "openid profile roles"
  });
  const resp = await fetch(`${IDAM_URL}/o/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body
  });
  if (!resp.ok) {
    throw new Error(`Token for ${email} failed: ${resp.status} ${await resp.text()}`);
  }
  const json = (await resp.json()) as { access_token: string };
  return json.access_token;
}

function makeUser(email: string, uid: string, accessToken: string): CmsUser {
  return {
    sub: uid,
    uid,
    email,
    name: "Test User",
    userType: "citizen",
    idamRoles: ["citizen"],
    accessToken,
    idToken: accessToken,
    refreshToken: ""
  };
}

async function stackUp(): Promise<boolean> {
  try {
    const [d, r] = await Promise.all([fetch(`${CCD_URL}/health`).then((r) => r.ok), fetch(`${RAS_URL}/health`).then((r) => r.ok)]);
    return d && r;
  } catch {
    return false;
  }
}

const stack = await stackUp();
const describeIfStack = stack ? describe : describe.skip;

describeIfStack("ccd-client against the local stack", () => {
  let citizen: CmsUser;
  let _sponsor: CmsUser;
  let ccdId = "";

  beforeAll(async () => {
    const [citUid, spUid] = await Promise.all([
      seedUser(CITIZEN.email, CITIZEN.roles),
      seedUser(SPONSOR.email, SPONSOR.roles),
      // ccd-data-store-api's own system user — CCD calls IDAM internally
      // with these credentials on every case mutation, defaults per the
      // image's application.properties.
      seedUser("data.store.idam.system.user@gmail.com", ["caseworker"], "Pa55word11"),
      // cms-template's system user — assignCaseRole authenticates as this
      // to call CCD's /case-users. In-app this is seeded at boot by
      // setupOidcClient(); the integration test boots no app, so seed here.
      // Password must match config idam.systemUserPassword.
      seedUser("cms-template-system@hmcts.net", ["caseworker-cms", "caseworker"], "changeme-local")
    ]);
    const [citToken, spToken] = await Promise.all([tokenFor(CITIZEN.email), tokenFor(SPONSOR.email)]);
    citizen = makeUser(CITIZEN.email, citUid, citToken);
    _sponsor = makeUser(SPONSOR.email, spUid, spToken);
  }, 30_000);

  afterAll(() => {
    if (ccdId) {
      console.log(`Created CCD case: ${ccdId}`);
    }
  });

  it("creates a CCD case and returns caseRef + ccdId", async () => {
    const { createCase } = await import("#ccd-client");
    const result = await createCase(citizen, {
      firstName: "Alex",
      lastName: "Citizen",
      applicantEmail: CITIZEN.email
    });

    expect(result.ccdId).toMatch(/^\d+$/);
    expect(result.caseRef).toBeTruthy();
    ccdId = result.ccdId;
  }, 30_000);

  it("submitEvent transitions the case via submitApplication", async () => {
    const { submitEvent } = await import("#ccd-client");

    await expect(submitEvent(citizen, ccdId, "submitApplication", { dateSubmitted: "2026-05-27" })).resolves.toBeUndefined();
  }, 30_000);

  it("CCD auto-assigns [CREATOR] and assignCaseRole writes [SPONSOR_1]", async () => {
    // CCD auto-assigns [CREATOR] to the case owner (as its own ccd_data
    // S2S identity) at createCase time. assignCaseRole writes [SPONSOR_*]
    // via CCD's POST /case-users, which forwards to RAS as ccd_data — the
    // only writer RAS's Drools rules accept (see libs/ccd-client/role-writer.ts).
    const { assignCaseRole, resolveRolesForCase } = await import("#ccd-client");

    await assignCaseRole(_sponsor.sub, ccdId, "[SPONSOR_1]");

    const citizenRoles = await resolveRolesForCase(citizen.accessToken, citizen.sub, ccdId);
    const sponsorRoles = await resolveRolesForCase(_sponsor.accessToken, _sponsor.sub, ccdId);

    expect(citizenRoles).toContain("[CREATOR]");
    expect(sponsorRoles).toContain("[SPONSOR_1]");
  }, 30_000);
});
