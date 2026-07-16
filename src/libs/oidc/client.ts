import config from "config";
import * as client from "openid-client";

const SIMULATOR_USERS = [
  { email: "citizen@dev.local", forename: "Alex", surname: "Citizen", password: "password", roles: [{ code: "citizen" }] },
  // `caseworker-cms-solicitor` drives deriveUserType() → "solicitor" and maps to
  // the `cms` jurisdiction (CCD splits the role on `-`, taking segment 1). The
  // bare `caseworker` role is required by CCD's V1EndpointsPathParamSecurityFilter
  // to query /aggregated/caseworkers/{uid}/jurisdictions — without it XUI's Create
  // Case screen 403s and shows no jurisdiction. `pui-case-manager` selects the XUI
  // professional header menu (Case list / Create case / Find case). See docs/ticket-10.
  {
    email: "recruiter@dev.local",
    forename: "Riley",
    surname: "Recruiter",
    password: "password",
    roles: [{ code: "caseworker-cms-solicitor" }, { code: "caseworker" }, { code: "pui-case-manager" }]
  },
  { email: "hr@dev.local", forename: "Harper", surname: "Reviewer", password: "password", roles: [{ code: "caseworker-cms" }] },
  // The system user needs caseworker-cms for CCD's case-type authorisation
  // — RAS reaches back to CCD via Feign when validating case-roles, and the
  // call uses this user's IDAM token. SIMULATOR_OIDC_USERS_*_ROLES in
  // docker-compose only accepts one role; /testing-support/accounts supports
  // a roles array, so we seed here.
  {
    email: "cms-template-system@hmcts.net",
    forename: "System",
    surname: "User",
    password: "changeme-local",
    roles: [{ code: "caseworker-cms" }, { code: "caseworker" }, { code: "caseworker-ras-validation" }]
  },
  // ccd-data-store-api's OWN system user (its image default
  // `data.store.idam.system.user@gmail.com`). On every createCase / submitEvent
  // the data-store fetches an IDAM token for this account to call back into
  // IDAM/RAS. The simulator only seeds users POSTed to /testing-support/accounts
  // (SIMULATOR_OIDC_USERS_* don't register for token grants), so without this
  // entry every case create fails 401 and the citizen journey can't start.
  {
    email: "data.store.idam.system.user@gmail.com",
    forename: "Data",
    surname: "Store",
    password: "password",
    roles: [{ code: "caseworker" }]
  }
];

let clientConfig: client.Configuration | undefined;

/**
 * Initialise the OIDC client against the configured IDAM issuer
 * (`config.idam.issuer`). Called once at app boot from `createApp()`.
 * When the issuer points at the local IDAM simulator, seed the three
 * stub identities via /testing-support/accounts so the login flow has
 * users to authenticate.
 */
export async function setupOidcClient(): Promise<client.Configuration> {
  if (clientConfig) {
    return clientConfig;
  }

  const issuer = new URL(config.get<string>("idam.issuer"));
  const clientId = config.get<string>("idam.clientId");
  const clientSecret = config.get<string>("idam.clientSecret");

  // The simulator runs over plain http; openid-client refuses non-https
  // discovery by default. Detect it by protocol rather than a specific
  // hostname — locally the discovered issuer can be `localhost` or the
  // docker-network name `idam-simulator` depending on how the simulator
  // resolves the caller's network.
  const isLocalSimulator = issuer.protocol === "http:";
  const discoveryOptions = isLocalSimulator ? { execute: [client.allowInsecureRequests] } : undefined;

  clientConfig = await client.discovery(issuer, clientId, clientSecret, undefined, discoveryOptions);

  if (isLocalSimulator) {
    await seedSimulatorUsers(issuer);
  }

  return clientConfig;
}

export function getOidcClient(): client.Configuration {
  if (!clientConfig) {
    throw new Error("OIDC client not initialised — call setupOidcClient() first");
  }
  return clientConfig;
}

export function oidcRedirectUri(): string {
  return config.get<string>("idam.redirectUri");
}

export function oidcScope(): string {
  return config.get<string>("idam.scope");
}

async function seedSimulatorUsers(issuer: URL): Promise<void> {
  // `issuer` is `http://localhost:5062/o`; trim the trailing `/o` for the
  // testing-support endpoint.
  const base = issuer.href.replace(/\/o\/?$/, "");
  for (const user of SIMULATOR_USERS) {
    try {
      await fetch(`${base}/testing-support/accounts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(user)
      });
    } catch {
      // Simulator may not be reachable in unit-test contexts; the test
      // double for openid-client also stubs discovery, so this never fires
      // in normal CI. Swallow.
    }
  }
}
