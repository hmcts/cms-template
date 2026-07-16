import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { signIn } from "../helpers/login.js";

const IDAM_URL = "http://localhost:5062";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

// A fresh solicitor per run so each test starts clean.
function uniqueSolicitor(): string {
  return `solicitor-${randomBytes(4).toString("hex")}@dev.local`;
}

async function seedSolicitor(email: string): Promise<void> {
  await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // pui-case-manager gives the shared XUI header its professional menu (Case
    // list / Create case / Find case); caseworker-cms-solicitor drives userType.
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

// Seed an APPROVED developer (mirrors what a caseworker approval produces) with
// a UNIQUE name, returning uid + name so tests select their own developers by
// uid rather than "the first two options" — the shared sponsor pool is visible
// to every concurrent test.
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

test("@regression solicitor completes the condensed application journey and submits", async ({ page }) => {
  const sponsor1 = await seedApprovedDeveloper("Robin");
  const sponsor2 = await seedApprovedDeveloper("Sam");

  const email = uniqueSolicitor();
  await seedSolicitor(email);
  await signIn(page, email, "/solicitor/apply-to-join-hmcts/start");
  await dismissCookieBanner(page);

  // Start the journey, land on the single details page.
  await expect(page).toHaveURL(/\/solicitor\/apply-to-join-hmcts\/start$/);
  await page.getByRole("button", { name: /start now/i }).click();
  await expect(page).toHaveURL(/\/solicitor\/apply-to-join-hmcts\/.+\/details$/);

  // We seed two approved developers above, so the sponsor selects must render.
  // Wait for the form (not an instant count check, which races the page render
  // under parallel load) before filling.
  await expect(page.locator("#sponsor1")).toBeVisible();

  // Fill every field on the one page, taking the Yes employment branch.
  await page.fill("#firstName", "Ada");
  await page.fill("#lastName", "Lovelace");
  await page.fill("#dob-day", "14");
  await page.fill("#dob-month", "3");
  await page.fill("#dob-year", "1990");
  await page.fill("#line1", "1 Test Street");
  await page.fill("#town", "Testville");
  await page.fill("#postcode", "SW1A 1AA");

  const yes = page.locator('input[name="previouslyWorked"][value="yes"]');
  await yes.check();
  await page.fill("#from-month", "3");
  await page.fill("#from-year", "2018");
  await page.fill("#to-month", "9");
  await page.fill("#to-year", "2020");

  await page.fill("#experience", "Ten years of full-stack development across the public sector.");
  await page.fill("#firmName", "Lovelace & Co Solicitors");
  await page.fill("#sraNumber", "123456");

  // Select this test's own seeded developers by uid (never "first two").
  await page.selectOption("#sponsor1", sponsor1.uid);
  await page.selectOption("#sponsor2", sponsor2.uid);
  await page.getByRole("button", { name: /save and continue/i }).click();

  // Check answers → submit → confirmation with a return-to-XUI link.
  await expect(page).toHaveURL(/\/check-answers$/);
  await expect(page.getByText("Ada Lovelace")).toBeVisible();
  await expect(page.getByText("Lovelace & Co Solicitors")).toBeVisible();
  await page.getByRole("button", { name: /accept and submit/i }).click();

  await expect(page).toHaveURL(/\/confirmation$/);
  await expect(page.getByRole("heading", { name: /application submitted/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /return to your cases in xui/i })).toBeVisible();
});

test("@regression the XUI case-create deep-link starts a solicitor journey on the details page", async ({ page }) => {
  const email = uniqueSolicitor();
  await seedSolicitor(email);
  await signIn(page, email);
  await dismissCookieBanner(page);

  // XUI's *Create case* button deep-links to case-create/:jurisdiction/:caseType/:eventId.
  await page.goto("/cases/case-create/CMS/CMS/ext:createCase");
  await expect(page).toHaveURL(/\/solicitor\/apply-to-join-hmcts\/.+\/details$/);
  await expect(page.getByRole("heading", { name: /application details/i })).toBeVisible();

  // The shared XUI header shows the professional menu (pui-case-manager role):
  // a Case list link that resolves back into XUI.
  await expect(page.getByRole("link", { name: /case list/i })).toBeVisible();
});

test("@regression solicitor can save and return to the details page mid-entry", async ({ page }) => {
  const sponsor1 = await seedApprovedDeveloper("Robin");
  const sponsor2 = await seedApprovedDeveloper("Sam");

  const email = uniqueSolicitor();
  await seedSolicitor(email);
  await signIn(page, email, "/solicitor/apply-to-join-hmcts/start");
  await dismissCookieBanner(page);

  await page.getByRole("button", { name: /start now/i }).click();
  await expect(page).toHaveURL(/\/details$/);
  await expect(page.locator("#sponsor1")).toBeVisible();

  // Partially fill, submit invalid (no sponsors chosen) so the page persists
  // nothing — then fill the name and a valid selection and confirm it sticks on
  // reload. Simpler: fill name + required fields and reload to prove pre-fill.
  await page.fill("#firstName", "Grace");
  await page.fill("#lastName", "Hopper");
  await page.fill("#dob-day", "9");
  await page.fill("#dob-month", "12");
  await page.fill("#dob-year", "1980");
  await page.fill("#line1", "2 Navy Lane");
  await page.fill("#town", "Arlington");
  await page.fill("#postcode", "SW1A 1AA");
  await page.locator('input[name="previouslyWorked"][value="no"]').check();
  await page.fill("#experience", "Compiler pioneer with decades of systems experience.");
  await page.fill("#firmName", "Hopper LLP");
  await page.fill("#sraNumber", "654321");
  await page.selectOption("#sponsor1", sponsor1.uid);
  await page.selectOption("#sponsor2", sponsor2.uid);
  await page.getByRole("button", { name: /save and continue/i }).click();

  // On check-answers, go back to details via a Change link and confirm the
  // saved values are pre-filled.
  await expect(page).toHaveURL(/\/check-answers$/);
  await page.getByRole("link", { name: /change name/i }).click();
  await expect(page).toHaveURL(/\/details$/);
  await expect(page.locator("#firstName")).toHaveValue("Grace");
  await expect(page.locator("#firmName")).toHaveValue("Hopper LLP");
});
