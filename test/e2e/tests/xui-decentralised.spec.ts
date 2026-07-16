import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

// Proves the decentralised-events wiring between the local XUI (Manage Cases,
// rpx-xui-webapp PR #5239 / branch srt-mc-22-06-26) and cms-template:
//
//   1. XUI serves our DECENTRALISED_CASE_TYPE_CONFIG (CMS → cms-template) to the
//      SPA via its authenticated /api/config/ui endpoint.
//   2. XUI's buildDecentralisedEventUrl composes {webUrl}/cases/{id}/event/{ext:*}
//      + ?expected_sub=, and cms-template's inbound dispatcher accepts it.
//
// XUI runs in docker-compose (yarn deps:up); skip cleanly if it isn't up so the
// core cms-template suite still runs without the heavy XUI stack.
const XUI = "http://localhost:3010";
const IDAM_URL = "http://localhost:5062";

async function xuiUp(): Promise<boolean> {
  try {
    const r = await fetch(`${XUI}/`, { redirect: "manual" });
    return r.status === 200 || r.status === 302;
  } catch {
    return false;
  }
}

async function seedProfessional(email: string): Promise<string> {
  const resp = await fetch(`${IDAM_URL}/testing-support/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      forename: "Test",
      surname: "Professional",
      password: "password",
      // caseworker-cms-solicitor drives cms-template's userType; caseworker is
      // required for CCD's Create Case jurisdiction query; pui-case-manager gives
      // XUI its professional menu + case access.
      roles: [{ code: "caseworker-cms-solicitor" }, { code: "caseworker" }, { code: "pui-case-manager" }]
    })
  });
  const { uuid } = (await resp.json().catch(() => ({}))) as { uuid?: string };
  return uuid ?? "";
}

test.describe("XUI ↔ cms-template decentralised events", () => {
  test.beforeAll(async () => {
    test.skip(!(await xuiUp()), "local XUI (docker-compose xui-webapp) is not running");
  });

  test("@decentralised XUI serves the CMS decentralised config to an authenticated session", async ({ page }) => {
    const email = `pro-${randomBytes(4).toString("hex")}@dev.local`;
    await seedProfessional(email);

    // Sign in to XUI through the IDAM simulator (its login form matches the
    // one cms-template uses).
    await page.goto(`${XUI}/auth/login`);
    await page.fill('input[name="username"]', email);
    await page.fill('input[name="password"]', "password");
    await page.click('button[type="submit"]');
    await page.waitForURL(new RegExp(`^${XUI}/`), { timeout: 30_000 });

    // The SPA reads decentralisedCaseTypeConfig from the authenticated UI-config
    // endpoint. Assert our env value (CMS → cms-template) made it through
    // env-var → node-config → API.
    // openRoutes is mounted at /external in the SRT branch (api/application.ts),
    // so the UI-config endpoint is /external/config/ui.
    const config = await page.evaluate(async () => {
      const res = await fetch("/external/config/ui", { headers: { accept: "application/json" } });
      const body = await res.text();
      try {
        return JSON.parse(body);
      } catch {
        return { __notJson: body.slice(0, 80) };
      }
    });

    expect(config, "should return the authenticated UI config").toBeTruthy();
    expect(config.decentralisedCaseTypeConfig).toMatchObject({ CMS: { webUrl: "http://localhost:3209" } });

    // Close the loop: compose the exact URL XUI's buildDecentralisedEventUrl
    // would produce from that config for an ext:viewCase event, and confirm
    // cms-template's inbound dispatcher accepts it (redirects an authed
    // solicitor on to /solicitor/case/... — here unauthenticated, so it bounces
    // to /login rather than 404ing, proving the route + expected_sub handling).
    const webUrl = config.decentralisedCaseTypeConfig.CMS.webUrl;
    const eventUrl = `${webUrl}/cases/1234123412341234/event/ext:viewCase?expected_sub=${encodeURIComponent(email)}`;
    const res = await page.request.get(eventUrl, { maxRedirects: 0 });
    expect(res.status(), "cms-template accepts XUI's decentralised event URL shape").toBe(302);
    expect(res.headers().location).toContain("/login");
  });

  test("@decentralised XUI Create Case offers the CMS jurisdiction + ext:createCase event", async ({ page }) => {
    const email = `pro-${randomBytes(4).toString("hex")}@dev.local`;
    const uid = await seedProfessional(email);

    await page.goto(`${XUI}/auth/login`);
    await page.fill('input[name="username"]', email);
    await page.fill('input[name="password"]', "password");
    await page.click('button[type="submit"]');
    await page.waitForURL(new RegExp(`^${XUI}/`), { timeout: 30_000 });

    // This is the call that populates XUI's Create Case screen (jurisdiction →
    // case type → event dropdowns), proxied through XUI's own /aggregated route
    // to CCD. It exercises everything the cms-template-side tests bypass: the
    // caseworker role gate, the DTSSE→CMS jurisdiction rename, and the
    // user-profile lookup. Empty here == the empty Create Case screen.
    const jurisdictions = await page.evaluate(async (userId) => {
      const res = await fetch(`/aggregated/caseworkers/${userId}/jurisdictions?access=create`, {
        headers: { accept: "application/json", "content-type": "application/json" }
      });
      return res.ok ? res.json() : { __status: res.status };
    }, uid);

    expect(Array.isArray(jurisdictions), `expected a jurisdiction list, got ${JSON.stringify(jurisdictions)}`).toBe(true);
    const cms = jurisdictions.find((j: { id: string }) => j.id === "CMS");
    expect(cms, "XUI Create Case should offer the CMS jurisdiction").toBeTruthy();
    const caseType = cms.caseTypes?.find((c: { id: string }) => c.id === "CMS");
    expect(caseType, "CMS jurisdiction should expose the CMS case type").toBeTruthy();
    const eventIds = (caseType.events ?? []).map((e: { id: string }) => e.id);
    expect(eventIds, "case type should expose the decentralised create event").toContain("ext:createCase");
  });
});
