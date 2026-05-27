import type { CmsUser } from "#oidc";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Integration smoke for libs/ccd-client/ against the local stack
// (yarn deps:up + ./scripts/import-ccd-definition.sh).
//
// What's verified today:
//   1. CCD round-trip (createCase + submitEvent) against
//      ccd-data-store-api on :4452.
//   2. RAS read path (resolveRolesForCase) hits am-role-assignment-
//      service on :4096 and returns a well-formed (possibly empty)
//      response.
//
// Deliberately not verified:
//   - [CREATOR] auto-assignment. CCD does not push role assignments
//     to RAS without additional configuration (Drools rules or a
//     pre-seeded am-role-assignments.json). PCS does this in
//     CftLibConfig#configure via lib.configureRoleAssignments(…).
//     Ticket 8 / a follow-up should land the equivalent for
//     cms-template — see docs/ticket-5/STACK_NOTES.md.
//   - assignCaseRole writes. Same root cause: RAS rejects the
//     request with "input parameter null/empty" because we don't
//     supply correlationId etc. needed by its validators, and even
//     valid requests are rejected by the Drools layer without
//     case-roles configured.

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
  if (!resp.ok) throw new Error(`Token for ${email} failed: ${resp.status} ${await resp.text()}`);
  const json = (await resp.json()) as { access_token: string };
  return json.access_token;
}

function makeUser(email: string, uid: string, accessToken: string): CmsUser {
  return {
    sub: uid,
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
    const [d, r] = await Promise.all([
      fetch(`${CCD_URL}/health`).then((r) => r.ok),
      fetch(`${RAS_URL}/health`).then((r) => r.ok)
    ]);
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
      seedUser("data.store.idam.system.user@gmail.com", ["caseworker"], "Pa55word11")
    ]);
    const [citToken, spToken] = await Promise.all([tokenFor(CITIZEN.email), tokenFor(SPONSOR.email)]);
    citizen = makeUser(CITIZEN.email, citUid, citToken);
    _sponsor = makeUser(SPONSOR.email, spUid, spToken);
  }, 30_000);

  afterAll(() => {
    if (ccdId) console.log(`Created CCD case: ${ccdId}`);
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

  it("resolveRolesForCase returns the user's assignments (empty until RAS is seeded)", async () => {
    const { resolveRolesForCase } = await import("#ccd-client");
    const roles = await resolveRolesForCase(citizen.accessToken, citizen.sub, ccdId);

    expect(Array.isArray(roles)).toBe(true);
    // No assertion on contents: CCD doesn't auto-push [CREATOR] to RAS
    // in this stack; a follow-up needs to mirror PCS's
    // CftLibConfig#configure / cftlib-am-role-assignments.json pattern.
  }, 30_000);
});
