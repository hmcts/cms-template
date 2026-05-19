import type { Page } from "@playwright/test";

/**
 * Drive the real OIDC flow against the IDAM simulator. Hits `/auth/login`,
 * fills in the simulator's username/password form, and lands back on the
 * post-callback page. After this returns the user is signed in.
 */
export async function signIn(page: Page, email: string, returnTo?: string): Promise<void> {
  const url = returnTo ? `/auth/login?returnTo=${encodeURIComponent(returnTo)}` : "/auth/login";
  await page.goto(url);
  await page.fill('input[name="username"]', email);
  await page.fill('input[name="password"]', "password");
  await page.click('button[type="submit"]');
}
