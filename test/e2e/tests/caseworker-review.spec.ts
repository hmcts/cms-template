import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

test("@regression HR reviewer sees the workbasket", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await expect(page).toHaveURL(/\/caseworker$/);
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await expect(page.getByRole("heading", { name: /applications awaiting review/i })).toBeVisible();
});
