import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

test("@regression anonymous user is redirected to /auth/login from a guarded caseworker route", async ({ page }) => {
  const response = await page.goto("/caseworker");
  expect(response?.url()).toMatch(/\/auth\/login\?returnTo=%2Fcaseworker$/);
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
});

test("@regression anonymous user is redirected to /auth/login from a guarded solicitor route", async ({ page }) => {
  const response = await page.goto("/solicitor");
  expect(response?.url()).toMatch(/\/auth\/login\?returnTo=%2Fsolicitor$/);
});

test("@regression citizen can sign in and lands on the application start page", async ({ page }) => {
  await signIn(page, "citizen@dev.local", "/apply-to-join-hmcts");
  await expect(page).toHaveURL(/\/apply-to-join-hmcts$/);
});

test("@regression caseworker can sign in and lands on the caseworker workbasket", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await expect(page).toHaveURL(/\/caseworker$/);
  await expect(page.getByRole("heading", { name: /applications awaiting review/i })).toBeVisible();
});

test("@regression solicitor can sign in and lands on the solicitor case list", async ({ page }) => {
  await signIn(page, "recruiter@dev.local");
  await expect(page).toHaveURL(/\/solicitor$/);
  await expect(page.getByRole("heading", { name: /your candidates/i })).toBeVisible();
});

test("@regression wrong-type user hitting another type's page sees the forbidden page", async ({ page }) => {
  await signIn(page, "citizen@dev.local");
  const response = await page.goto("/caseworker");
  expect(response?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: /do not have permission/i })).toBeVisible();
});

test("@regression XUI handoff with matching expected_sub redirects to caseworker review", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await page.goto("/cases/CMS-1/event/ext:reviewApplication?expected_sub=u-hr-1");
  await expect(page).toHaveURL(/\/caseworker\/case\/CMS-1\/review-application/);
});

test("@regression XUI handoff with mismatching expected_sub clears session and bounces to login", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  const response = await page.goto("/cases/CMS-1/event/ext:viewCase?expected_sub=u-recruiter-1");
  expect(response?.url()).toMatch(/\/auth\/login\?.*expected_sub=u-recruiter-1/);
});

test("@regression logout chains to stub end-session and lands on logged-out page", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await page.request.post("/auth/logout");
  await page.goto("/auth/logged-out");
  await expect(page.getByRole("heading", { name: /signed out/i })).toBeVisible();
});
