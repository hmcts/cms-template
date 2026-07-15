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

// An APPROVED developer so the citizen is both selectable as a sponsor and can
// reach their own dashboard. Returns their reference.
async function seedApprovedDeveloper(uid: string, firstName: string, lastName: string): Promise<string> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const caseId = randomUUID();
    const reference = `CMS-${Date.now()}-${randomBytes(2).toString("hex")}`;
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.bypass_rls', 'true', true)");
    await client.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, $2, 'APPROVED', 0)", [caseId, reference]);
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

// Read a local case's state by reference (bypass RLS) — the authoritative
// assertion that an endorsement did (or didn't) transition the case.
async function caseStateByReference(reference: string): Promise<string | undefined> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.bypass_rls', 'true', true)");
    const r = await client.query("SELECT state FROM case_data WHERE reference = $1", [reference]);
    await client.query("ROLLBACK");
    return r.rows[0]?.state;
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

// Drive a fresh applicant through the ticket-6 journey to submission, picking
// the two given developers as sponsors — the only path that writes real RAS
// [SPONSOR] grants (one per sponsor). Returns the applicant's case reference.
async function submitApplicationSelectingSponsors(browser: Browser, sponsor1Uid: string, sponsor2Uid: string): Promise<string> {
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
  await page.selectOption("#sponsor1", sponsor1Uid);
  await page.selectOption("#sponsor2", sponsor2Uid);
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/check-answers$/);
  await page.getByRole("button", { name: /accept and submit/i }).click();
  await expect(page).toHaveURL(/\/([A-Za-z0-9-]+)\/confirmation$/);
  const applicantRef = new URL(page.url()).pathname.split("/").slice(-2)[0];
  await context.close();
  return applicantRef;
}

// Sign a sponsor in and drive their endorsement journey from the dashboard.
async function endorseAsSponsor(browser: Browser, email: string): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email);
  await dismissCookieBanner(page);
  await page.goto("/apply-to-join-hmcts");

  await page.getByRole("link", { name: /provide supporting statement/i }).click();
  await expect(page).toHaveURL(/\/sponsor\/review$/);
  await expect(page.getByText("Jordan Applicant")).toBeVisible();
  // The review Continue is a govukButton with href → renders <a role="button">.
  await page.getByRole("button", { name: /continue/i }).click();

  await expect(page).toHaveURL(/\/sponsor\/statement$/);
  await page.fill("#statement", "I have worked with Jordan for years and wholeheartedly support this application.");
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/sponsor\/check-answers$/);
  await page.getByRole("button", { name: /submit endorsement/i }).click();
  await expect(page).toHaveURL(/\/sponsor\/confirmation$/);
  await expect(page.getByRole("heading", { name: /supporting statement submitted/i })).toBeVisible();
  await context.close();
}

test.describe("citizen sponsor endorsement journey", () => {
  test.beforeEach(async () => {
    const stackUp = await fetch("http://localhost:4452/health")
      .then((r) => r.ok)
      .catch(() => false);
    test.skip(!stackUp, "CCD/RAS stack not running (yarn deps:up)");
  });

  test("@regression both endorsements move the case to AWAITING_REVIEW; the first leaves it AWAITING_SPONSOR", async ({ browser }) => {
    const email1 = uniqueEmail("sponsor1");
    const uid1 = await seedCitizen(email1);
    await seedApprovedDeveloper(uid1, "Robin", "Sponsor");
    const email2 = uniqueEmail("sponsor2");
    const uid2 = await seedCitizen(email2);
    await seedApprovedDeveloper(uid2, "Sam", "Backer");

    const applicantRef = await submitApplicationSelectingSponsors(browser, uid1, uid2);
    expect(await caseStateByReference(applicantRef)).toBe("AWAITING_SPONSOR");

    // First sponsor endorses — case stays AWAITING_SPONSOR.
    await endorseAsSponsor(browser, email1);
    expect(await caseStateByReference(applicantRef)).toBe("AWAITING_SPONSOR");

    // Second sponsor endorses — case advances to AWAITING_REVIEW.
    await endorseAsSponsor(browser, email2);
    expect(await caseStateByReference(applicantRef)).toBe("AWAITING_REVIEW");
  });

  test("@regression a sponsor cannot re-enter the journey and sees their own statement only", async ({ page, browser }) => {
    const email1 = uniqueEmail("sponsor1");
    const uid1 = await seedCitizen(email1);
    await seedApprovedDeveloper(uid1, "Robin", "Sponsor");
    const email2 = uniqueEmail("sponsor2");
    const uid2 = await seedCitizen(email2);
    await seedApprovedDeveloper(uid2, "Sam", "Backer");

    await submitApplicationSelectingSponsors(browser, uid1, uid2);
    await endorseAsSponsor(browser, email1);

    // Sponsor 1 returns: the dashboard now offers "view your statement", not a
    // fresh endorse link, and the statement they see is their own.
    await signIn(page, email1);
    await dismissCookieBanner(page);
    await page.goto("/apply-to-join-hmcts");
    await expect(page.getByRole("link", { name: /view your statement/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /provide supporting statement/i })).toHaveCount(0);
    await page.getByRole("link", { name: /view your statement/i }).click();
    await expect(page).toHaveURL(/\/sponsor\/confirmation$/);
    await expect(page.getByText(/wholeheartedly support this application/i)).toBeVisible();
  });
});
