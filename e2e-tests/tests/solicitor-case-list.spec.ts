import { expect, test } from "@playwright/test";

test("@smoke recruiter sees the XUI chrome on the case list", async ({ page }) => {
  await page.goto("/solicitor?signin=recruiter@dev.local");
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await expect(page.getByRole("link", { name: "Case list" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /your candidates/i })).toBeVisible();
});
