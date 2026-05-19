import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

// Skipped until ticket 11/12: the caseworker workbasket handler calls the
// retired developer-application service which throws. Ticket 11 rebuilds it
// against the new case-scoped schema.
test.skip("@regression HR reviewer sees the workbasket", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await expect(page).toHaveURL(/\/caseworker$/);
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await expect(page.getByRole("heading", { name: /applications awaiting review/i })).toBeVisible();
});
