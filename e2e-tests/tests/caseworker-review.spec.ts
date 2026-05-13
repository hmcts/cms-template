import { expect, test } from "@playwright/test";

test("@regression HR reviewer sees the workbasket", async ({ page }) => {
  await page.goto("/caseworker?signin=hr@dev.local");
  await expect(page.locator(".cms-xui-header")).toBeVisible();
  await expect(page.getByRole("heading", { name: /applications awaiting review/i })).toBeVisible();
});
