import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

// Skipped until ticket 9: the solicitor application journey calls the retired
// developer-application service (createDraft/updateDraft/submit) which all
// throw. Ticket 9 rewires the journey against the new case-scoped schema.
test.skip("@regression recruiter can submit on behalf of a candidate", async ({ page }) => {
  await signIn(page, "recruiter@dev.local", "/solicitor/apply-to-join-hmcts/start");
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await page.getByRole("button", { name: /start application/i }).click();

  await page.fill("#applicantName", "Sam Candidate");
  await page.fill("#applicantEmail", "sam@example.com");
  await page.fill("#githubUsername", "sam-c");
  await page.fill("#location", "Leeds");
  await page.getByRole("button", { name: /continue/i }).click();

  await page.fill("#yearsExperience", "3");
  await page.getByLabel("Java", { exact: true }).check();
  await page.getByLabel("Spring Boot", { exact: true }).check();
  await page.fill("#motivation", "Sam is keen to work on high-impact government services and has the right experience.");
  await page.getByRole("button", { name: /continue/i }).click();

  await expect(page).toHaveURL(/check-answers$/);
  await page.getByRole("button", { name: /submit on behalf/i }).click();

  await expect(page).toHaveURL(/\/solicitor$/);
});
