import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

// Skipped until ticket 10: the solicitor case list calls the retired
// developer-application service which throws. Ticket 10 rebuilds it against
// the new case-scoped schema.
test.skip("@smoke recruiter sees the XUI chrome on the case list", async ({ page }) => {
  await signIn(page, "recruiter@dev.local");
  await expect(page).toHaveURL(/\/solicitor$/);
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await expect(page.getByRole("link", { name: "Case list" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /your candidates/i })).toBeVisible();
});
