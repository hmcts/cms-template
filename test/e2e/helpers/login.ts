import type { Page } from "@playwright/test";

const NAME_BY_EMAIL: Record<string, string> = {
  "citizen@dev.local": "Alex Citizen",
  "recruiter@dev.local": "Riley Recruiter",
  "hr@dev.local": "Harper Reviewer"
};

/**
 * Drive the stub IDAM login flow. After this returns the user is signed
 * in and `req.user` is populated for every subsequent request from this
 * page.
 *
 * `returnTo` lets the test arrive at a specific page post-sign-in.
 */
export async function signIn(page: Page, email: keyof typeof NAME_BY_EMAIL, returnTo?: string): Promise<void> {
  const url = returnTo ? `/auth/login?returnTo=${encodeURIComponent(returnTo)}` : "/auth/login";
  await page.goto(url);
  await page.getByRole("button", { name: new RegExp(`sign in as ${NAME_BY_EMAIL[email]}`, "i") }).click();
}
