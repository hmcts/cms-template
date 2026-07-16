import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { signIn } from "../helpers/login.js";

const IDAM_URL = "http://localhost:5062";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

function uniqueSolicitor(): string {
  return `solicitor-${randomBytes(4).toString("hex")}@dev.local`;
}

async function seedSolicitor(email: string): Promise<void> {
  await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      forename: "Test",
      surname: "Solicitor",
      password: "password",
      roles: [{ code: "caseworker-cms-solicitor" }, { code: "caseworker" }, { code: "pui-case-manager" }]
    })
  });
}

interface Developer {
  uid: string;
  name: string;
}

// Seed an APPROVED developer with a UNIQUE name so concurrent tests can't
// collide in the shared sponsor pool (duplicate display names would make the
// summary ambiguous). Returns the uid + name so the test selects and asserts
// exactly its own developers, not "the first two in the list".
async function seedApprovedDeveloper(label: string): Promise<Developer> {
  const suffix = randomBytes(3).toString("hex");
  const firstName = `${label}${suffix}`;
  const lastName = "Dev";
  const email = `dev-${suffix}@dev.local`;
  const resp = await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, forename: firstName, surname: lastName, password: "password", roles: [{ code: "citizen" }] })
  });
  const { uuid } = (await resp.json().catch(() => ({}))) as { uuid?: string };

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
      uuid ?? ""
    ]);
    await client.query("COMMIT");
  } finally {
    await client.end();
  }
  return { uid: uuid ?? "", name: `${firstName} ${lastName}` };
}

async function dismissCookieBanner(page: Page): Promise<void> {
  const accept = page.getByRole("button", { name: /accept analytics cookies/i });
  if (await accept.isVisible().catch(() => false)) {
    await accept.click();
  }
}

// Drive the ticket-9 journey to a submitted case, choosing the two given
// developers as sponsors, and return its reference.
async function submitApplication(page: Page, sponsors: [Developer, Developer]): Promise<string> {
  await page.getByRole("button", { name: /start now/i }).click();
  await expect(page).toHaveURL(/\/details$/);
  await expect(page.locator("#sponsor1")).toBeVisible();

  await page.fill("#firstName", "Ada");
  await page.fill("#lastName", "Lovelace");
  await page.fill("#dob-day", "14");
  await page.fill("#dob-month", "3");
  await page.fill("#dob-year", "1990");
  await page.fill("#line1", "1 Test Street");
  await page.fill("#town", "Testville");
  await page.fill("#postcode", "SW1A 1AA");
  await page.locator('input[name="previouslyWorked"][value="no"]').check();
  await page.fill("#experience", "Ten years of full-stack development across the public sector.");
  await page.fill("#firmName", "Lovelace & Co Solicitors");
  await page.fill("#sraNumber", "123456");
  // Select this test's OWN seeded developers by uid — never "the first two",
  // which under parallel runs are other tests' developers.
  await page.selectOption("#sponsor1", sponsors[0].uid);
  await page.selectOption("#sponsor2", sponsors[1].uid);
  await page.getByRole("button", { name: /save and continue/i }).click();

  await expect(page).toHaveURL(/\/check-answers$/);
  await page.getByRole("button", { name: /accept and submit/i }).click();
  await expect(page).toHaveURL(/\/confirmation$/);

  // .../apply-to-join-hmcts/{ref}/confirmation → pull {ref}.
  const match = page.url().match(/apply-to-join-hmcts\/([^/]+)\/confirmation/);
  if (!match) {
    throw new Error(`could not extract case reference from ${page.url()}`);
  }
  return decodeURIComponent(match[1]);
}

test("@regression solicitor sees a read-only view of a case they created", async ({ page }) => {
  const sponsor1 = await seedApprovedDeveloper("Robin");
  const sponsor2 = await seedApprovedDeveloper("Sam");

  const email = uniqueSolicitor();
  await seedSolicitor(email);
  await signIn(page, email, "/solicitor/apply-to-join-hmcts/start");
  await dismissCookieBanner(page);

  const ref = await submitApplication(page, [sponsor1, sponsor2]);

  await page.goto(`/solicitor/case/${ref}`);
  await expect(page.getByRole("heading", { name: /^Application$/i })).toBeVisible();
  await expect(page.getByText("Ada Lovelace")).toBeVisible();
  await expect(page.getByText("Lovelace & Co Solicitors")).toBeVisible();
  await expect(page.getByText(sponsor1.name)).toBeVisible();
  await expect(page.getByText(sponsor2.name)).toBeVisible();

  // Read-only: no Change links, no submit button.
  await expect(page.getByRole("link", { name: /^Change/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /accept and submit/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /return to your cases in xui/i })).toBeVisible();
});

test("@regression a solicitor who is not the creator is refused the case view", async ({ page, browser }) => {
  const sponsor1 = await seedApprovedDeveloper("Robin");
  const sponsor2 = await seedApprovedDeveloper("Sam");

  // Creator submits a case.
  const creatorEmail = uniqueSolicitor();
  await seedSolicitor(creatorEmail);
  await signIn(page, creatorEmail, "/solicitor/apply-to-join-hmcts/start");
  await dismissCookieBanner(page);
  const ref = await submitApplication(page, [sponsor1, sponsor2]);

  // A different solicitor (not [CREATOR] on this case) is 403'd.
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  try {
    const otherEmail = uniqueSolicitor();
    await seedSolicitor(otherEmail);
    await signIn(otherPage, otherEmail, `/solicitor/case/${ref}`);
    await dismissCookieBanner(otherPage);
    await otherPage.goto(`/solicitor/case/${ref}`);
    await expect(otherPage.getByRole("heading", { name: /do not have permission/i })).toBeVisible();
  } finally {
    await otherContext.close();
  }
});
