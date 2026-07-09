import { randomBytes, randomUUID } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { signIn } from "../helpers/login.js";

const IDAM_URL = "http://localhost:5062";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomBytes(4).toString("hex")}@dev.local`;
}

async function seedCitizen(email: string): Promise<string> {
  const resp = await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, forename: "Test", surname: "Citizen", password: "password", roles: [{ code: "citizen" }] })
  });
  const json = (await resp.json().catch(() => ({}))) as { uuid?: string };
  return json.uuid ?? "";
}

/**
 * Insert a local case (any state) owned by `uid`, bypassing RLS. Returns the
 * reference. Mirrors what the ticket-6 journey + a caseworker decision would
 * eventually produce; lets the dashboard tests assert each own-case state
 * without driving the whole journey.
 */
async function seedCaseFor(uid: string, state: string, firstName = "Alex", lastName = "Citizen"): Promise<string> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const caseId = randomUUID();
    const reference = `CMS-${Date.now()}-${randomBytes(2).toString("hex")}`;
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.bypass_rls', 'true', true)");
    await client.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, $2, $3, 0)", [caseId, reference, state]);
    await client.query("INSERT INTO applicant (id, case_id, first_name, last_name, user_id) VALUES ($1, $2, $3, $4, $5)", [
      randomUUID(),
      caseId,
      firstName,
      lastName,
      uid
    ]);
    await client.query("COMMIT");
    return reference;
  } finally {
    await client.end();
  }
}

async function dismissCookieBanner(page: Page): Promise<void> {
  const accept = page.getByRole("button", { name: /accept analytics cookies/i });
  if (await accept.isVisible().catch(() => false)) {
    await accept.click();
  }
}

// Drive a fresh applicant's full ticket-6 journey to submission, selecting the
// two seeded APPROVED developers as sponsors. This is the only path that
// produces a *real* RAS [SPONSOR_1|2] grant, which is what the dashboard's
// refresh-on-load must pick up. Runs in a fully isolated browser context so it
// doesn't inherit the signed-in sponsor's IDAM SSO cookie.
async function submitApplicationSelectingSponsors(browser: Browser, sponsor1Uid: string, sponsor2Uid: string): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = uniqueEmail("applicant");
  await seedCitizen(email);
  await signIn(page, email);
  await dismissCookieBanner(page);

  await page.getByRole("button", { name: /start now/i }).click();
  await page.fill("#firstName", "Jordan");
  await page.fill("#lastName", "Applicant");
  await page.getByRole("button", { name: /save and continue/i }).click();
  await page.fill("#dob-day", "14");
  await page.fill("#dob-month", "3");
  await page.fill("#dob-year", "1990");
  await page.getByRole("button", { name: /save and continue/i }).click();
  await page.fill("#line1", "1 Test Street");
  await page.fill("#town", "Testville");
  await page.fill("#postcode", "SW1A 1AA");
  await page.getByRole("button", { name: /save and continue/i }).click();
  await page.locator('input[name="previouslyWorked"][value="no"]').check();
  await page.getByRole("button", { name: /save and continue/i }).click();
  await page.fill("#experience", "I have several years of full-stack development experience.");
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/sponsors$/);
  // Select our two seeded developers by uid (the option value) so the grant
  // lands on the citizen under test — the pool may hold others from prior runs.
  await page.selectOption("#sponsor1", sponsor1Uid);
  await page.selectOption("#sponsor2", sponsor2Uid);
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/check-answers$/);
  await page.getByRole("button", { name: /accept and submit/i }).click();
  await expect(page).toHaveURL(/\/confirmation$/);
  await context.close();
}

test("@regression citizen with no case is redirected from the dashboard to start", async ({ page }) => {
  const email = uniqueEmail("citizen");
  await seedCitizen(email);
  await signIn(page, email);
  await dismissCookieBanner(page);

  await page.goto("/apply-to-join-hmcts");
  await expect(page).toHaveURL(/\/apply-to-join-hmcts\/start$/);
  await expect(page.getByRole("button", { name: /start now/i })).toBeVisible();
});

test("@regression citizen mid-draft is redirected from the dashboard to resume", async ({ page }) => {
  const email = uniqueEmail("citizen");
  const uid = await seedCitizen(email);
  await seedCaseFor(uid, "DRAFT");
  await signIn(page, email);
  await dismissCookieBanner(page);

  await page.goto("/apply-to-join-hmcts");
  await expect(page).toHaveURL(/\/apply-to-join-hmcts\/start$/);
  await expect(page.getByRole("heading", { name: /application in progress/i })).toBeVisible();
});

test("@regression citizen with a submitted case sees their status on the dashboard", async ({ page }) => {
  const email = uniqueEmail("citizen");
  const uid = await seedCitizen(email);
  await seedCaseFor(uid, "AWAITING_REVIEW");
  await signIn(page, email);
  await dismissCookieBanner(page);

  await page.goto("/apply-to-join-hmcts");
  await expect(page).toHaveURL(/\/apply-to-join-hmcts$/);
  await expect(page.getByRole("heading", { name: "Your applications", exact: true })).toBeVisible();
  await expect(page.getByText(/under review by a caseworker/i)).toBeVisible();
});

// The mid-session sponsor-grant refresh path. Requires the full CCD + RAS
// stack (the grant is written to RAS by the applicant journey's submit, and
// the dashboard reads it back via refreshAllCaseRoles). Skips cleanly when
// the stack isn't reachable, matching the ccd-client integration test.
test("@regression a sponsor grant made after login appears on dashboard reload", async ({ page, browser }) => {
  const stackUp = await fetch("http://localhost:4452/health")
    .then((r) => r.ok)
    .catch(() => false);
  test.skip(!stackUp, "CCD/RAS stack not running (yarn deps:up)");

  // Our citizen is an APPROVED developer: they see the dashboard AND are
  // selectable as a sponsor. A second APPROVED dev completes the pool.
  const email = uniqueEmail("sponsor");
  const uid = await seedCitizen(email);
  await seedCaseFor(uid, "APPROVED", "Robin", "Sponsor");
  const otherEmail = uniqueEmail("dev");
  const otherUid = await seedCitizen(otherEmail);
  await seedCaseFor(otherUid, "APPROVED", "Sam", "Backer");

  // Sign in and confirm the dashboard shows an empty vouch list up front.
  await signIn(page, email);
  await dismissCookieBanner(page);
  await page.goto("/apply-to-join-hmcts");
  await expect(page.getByText(/you have not been asked to sponsor any applications/i)).toBeVisible();

  // In a separate context, an applicant submits and picks our citizen as a
  // sponsor — writing a real [SPONSOR_1|2] grant to RAS. No re-login here.
  await submitApplicationSelectingSponsors(browser, uid, otherUid);

  // Reload the dashboard in the original session: refreshAllCaseRoles picks
  // up the new grant and the case appears in the vouch list.
  await page.reload();
  await expect(page.getByRole("heading", { name: /applications you've been asked to sponsor/i })).toBeVisible();
  await expect(page.getByText("Jordan Applicant")).toBeVisible();
  // Ticket 8 made this a live link into the endorsement journey (was disabled
  // in ticket 7). It targets the sponsor review page for the applicant's case.
  const action = page.getByRole("link", { name: /provide supporting statement/i });
  await expect(action).toBeVisible();
  await expect(action).toHaveAttribute("href", /\/apply-to-join-hmcts\/[^/]+\/sponsor\/review$/);
});
