import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

// Skipped until ticket 6: the citizen application journey calls the retired
// developer-application service (createDraft/updateDraft/submit) which all
// throw. Ticket 6 rewires the journey against the new case-scoped schema.
test.skip("@smoke citizen can complete the developer onboarding journey", async ({ page }) => {
  await signIn(page, "citizen@dev.local", "/apply-to-join-hmcts/start");
  await expect(page.getByRole("heading", { name: /apply to join hmcts/i })).toBeVisible();
  await page.getByRole("button", { name: /start/i }).click();

  await expect(page).toHaveURL(/personal-details$/);
  await page.fill("#applicantName", "Alex Citizen");
  await page.fill("#applicantEmail", "alex@example.com");
  await page.fill("#githubUsername", "alex");
  await page.fill("#location", "Manchester");
  await page.getByRole("button", { name: /continue/i }).click();

  await expect(page).toHaveURL(/experience$/);
  await page.fill("#yearsExperience", "5");
  await page.getByLabel("TypeScript", { exact: true }).check();
  await page.getByLabel("Express", { exact: true }).check();
  await page.getByLabel("React", { exact: true }).check();
  await page.fill("#motivation", "I want to work on services that matter to citizens and learn from a great team.");
  await page.getByRole("button", { name: /continue/i }).click();

  await expect(page).toHaveURL(/check-answers$/);
  await page.getByRole("button", { name: /submit/i }).click();

  await expect(page).toHaveURL(/confirmation/);
  await expect(page.getByText(/application submitted/i)).toBeVisible();
});
