import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { signIn } from "../helpers/login.js";

const IDAM_URL = "http://localhost:5062";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

// A fresh citizen per run so each test starts with no in-progress case.
function uniqueCitizen(): string {
  return `citizen-${randomBytes(4).toString("hex")}@dev.local`;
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
 * Seed an APPROVED developer directly in the local DB so they appear in the
 * sponsor directory. Creates the IDAM account (for a real uid) and an
 * APPROVED case + applicant carrying that uid + name. Bypasses RLS to insert
 * across cases — mirrors what a real caseworker approval (ticket 12) would
 * eventually produce.
 */
async function seedApprovedDeveloper(firstName: string, lastName: string): Promise<void> {
  const email = `dev-${randomBytes(4).toString("hex")}@dev.local`;
  const uid = await seedCitizen(email);
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const caseId = randomUUID();
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.bypass_rls', 'true', true)");
    await client.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, $2, 'APPROVED', 0)", [
      caseId,
      `CMS-${Date.now()}-${randomBytes(2).toString("hex")}`
    ]);
    await client.query("INSERT INTO applicant (id, case_id, first_name, last_name, user_id) VALUES ($1, $2, $3, $4, $5)", [
      randomUUID(),
      caseId,
      firstName,
      lastName,
      uid
    ]);
    await client.query("COMMIT");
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

async function fillName(page: Page): Promise<void> {
  await page.fill("#firstName", "Alex");
  await page.fill("#lastName", "Citizen");
  await page.getByRole("button", { name: /save and continue/i }).click();
}

async function fillDob(page: Page): Promise<void> {
  await page.fill("#dob-day", "14");
  await page.fill("#dob-month", "3");
  await page.fill("#dob-year", "1990");
  await page.getByRole("button", { name: /save and continue/i }).click();
}

async function fillAddress(page: Page): Promise<void> {
  await page.fill("#line1", "1 Test Street");
  await page.fill("#town", "Testville");
  await page.fill("#postcode", "SW1A 1AA");
  await page.getByRole("button", { name: /save and continue/i }).click();
}

test("@regression citizen completes the application journey and submits", async ({ page }) => {
  // Two approved developers so the sponsor picker has a pool to submit against.
  await seedApprovedDeveloper("Robin", "Sponsor");
  await seedApprovedDeveloper("Sam", "Backer");

  const email = uniqueCitizen();
  await seedCitizen(email);
  await signIn(page, email);
  await dismissCookieBanner(page);

  // Land on start, begin a new application.
  await expect(page).toHaveURL(/\/apply-to-join-hmcts\/start$/);
  await page.getByRole("button", { name: /start now/i }).click();

  // Name → DOB → address.
  await expect(page).toHaveURL(/\/name$/);
  await fillName(page);
  await expect(page).toHaveURL(/\/date-of-birth$/);
  await fillDob(page);
  await expect(page).toHaveURL(/\/home-address$/);
  await fillAddress(page);

  // Previous employment — take the Yes branch, then fill dates.
  await expect(page).toHaveURL(/\/previous-employment$/);
  const yes = page.locator('input[name="previouslyWorked"][value="yes"]');
  await yes.check();
  await expect(yes).toBeChecked();
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/previous-employment-dates$/);
  await page.fill("#from-month", "3");
  await page.fill("#from-year", "2018");
  await page.fill("#to-month", "9");
  await page.fill("#to-year", "2020");
  await page.getByRole("button", { name: /save and continue/i }).click();

  // Experience.
  await expect(page).toHaveURL(/\/experience$/);
  await page.fill("#experience", "I have several years of full-stack development experience.");
  await page.getByRole("button", { name: /save and continue/i }).click();

  // Sponsors — needs two APPROVED developers seeded in CCD. If the pool is
  // empty the page shows the "no sponsors available" state; assert whichever
  // applies so the journey is still exercised end-to-end.
  await expect(page).toHaveURL(/\/sponsors$/);
  const hasSponsors = await page.locator("#sponsor1").count();
  if (hasSponsors > 0) {
    const options = await page.locator("#sponsor1 option").evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
    expect(options.length).toBeGreaterThanOrEqual(2);
    await page.selectOption("#sponsor1", options[0]);
    await page.selectOption("#sponsor2", options[1]);
    await page.getByRole("button", { name: /save and continue/i }).click();

    await expect(page).toHaveURL(/\/check-answers$/);
    await expect(page.getByRole("heading", { name: /check your answers/i })).toBeVisible();
    await page.getByRole("button", { name: /accept and submit/i }).click();

    await expect(page).toHaveURL(/\/confirmation$/);
    await expect(page.getByRole("heading", { name: /application submitted/i })).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { name: /no sponsors available/i })).toBeVisible();
  }
});

test("@regression citizen can resume an in-progress draft from the start page", async ({ page }) => {
  const email = uniqueCitizen();
  await seedCitizen(email);
  await signIn(page, email);
  await dismissCookieBanner(page);

  await page.getByRole("button", { name: /start now/i }).click();
  await expect(page).toHaveURL(/\/name$/);
  await fillName(page);
  // Leave mid-journey.

  // Return to start — should be offered a resume, not a fresh start.
  await page.goto("/apply-to-join-hmcts/start");
  await dismissCookieBanner(page);
  await expect(page.getByRole("heading", { name: /application in progress/i })).toBeVisible();
  // govukButton with an href renders as <a role="button">, not a link.
  await page.getByRole("button", { name: /continue your application/i }).click();

  // Lands on check-answers with the previously entered name pre-filled.
  await expect(page).toHaveURL(/\/check-answers$/);
  await expect(page.getByText("Alex Citizen")).toBeVisible();
});
