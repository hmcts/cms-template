import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/login.js";

// The rse-idam-simulator returns the user's email as the OIDC `sub`
// claim (real IDAM uses a UUID). validateExpectedSub compares what XUI
// hands in via ?expected_sub=... against req.user.sub, so the E2E
// expected_sub values must match what the simulator issues.
const SUB_BY_EMAIL = {
  "hr@dev.local": "hr@dev.local",
  "recruiter@dev.local": "recruiter@dev.local",
  "citizen@dev.local": "citizen@dev.local"
} as const;

test("@regression anonymous user hitting a guarded caseworker route lands on IDAM login", async ({ page }) => {
  await page.goto("/caseworker");
  await expect(page).toHaveURL(/localhost:5062\/login\?/);
  await expect(page.getByRole("heading", { name: /idam/i })).toBeVisible();
});

test("@regression anonymous user hitting a guarded solicitor route lands on IDAM login", async ({ page }) => {
  await page.goto("/solicitor");
  await expect(page).toHaveURL(/localhost:5062\/login\?/);
});

test("@regression citizen can sign in and lands on the application start holding page", async ({ page }) => {
  await signIn(page, "citizen@dev.local");
  await expect(page).toHaveURL(/\/apply-to-join-hmcts\/start$/);
  await expect(page.getByRole("heading", { name: /apply to join hmcts/i })).toBeVisible();
});

test("@regression caseworker can sign in and lands on /caseworker holding page", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await expect(page).toHaveURL(/\/caseworker$/);
  await expect(page.getByRole("heading", { name: /caseworker workbasket/i })).toBeVisible();
});

test("@regression solicitor can sign in and lands on /solicitor holding page", async ({ page }) => {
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

test("@regression XUI handoff with matching expected_sub redirects through the inbound router", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await page.goto(`/cases/CMS-1/event/ext:reviewApplication?expected_sub=${SUB_BY_EMAIL["hr@dev.local"]}`);
  // The inbound router redirects to the page the event maps to. That URL
  // itself 404s today (ticket 12 builds the destination), but the redirect
  // contract is what ticket 3 is asserting.
  await expect(page).toHaveURL(/\/caseworker\/case\/CMS-1\/review-application/);
});

test("@regression XUI handoff with mismatching expected_sub clears session and bounces to login", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await page.goto(`/cases/CMS-1/event/ext:viewCase?expected_sub=${SUB_BY_EMAIL["recruiter@dev.local"]}`);
  // Mismatch → session cleared → /auth/login → IDAM
  await expect(page).toHaveURL(/localhost:5062\/login\?/);
});

test("@regression logout chains to IDAM endSession and lands back on /auth/logged-out", async ({ page }) => {
  await signIn(page, "hr@dev.local");
  await page.goto("/auth/logout");
  await expect(page).toHaveURL(/\/auth\/logged-out$/);
  await expect(page.getByRole("heading", { name: /signed out/i })).toBeVisible();
});
