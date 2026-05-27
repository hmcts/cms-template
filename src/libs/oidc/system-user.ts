import config from "config";
import { decodeJwt } from "jose";

interface CachedToken {
  token: string;
  expiresAt: number;
}

const REFRESH_BUFFER_SECONDS = 30;
let cached: CachedToken | undefined;

/**
 * Acquire an IDAM access token for the cms-template system user. Used
 * by `assignCaseRole` (and similar privileged Role Assignment Service
 * writes) where the requesting citizen / solicitor doesn't have the
 * scope to assign roles to third parties.
 *
 * Uses the OAuth 2.0 Resource Owner Password grant against IDAM's
 * token endpoint with the system user's credentials from
 * `config.idam.systemUserSub` / `idam.systemUserPassword`. Memoised in
 * module scope; refreshes when `exp - 30s <= now`.
 *
 * See `docs/ticket-5/SPECIFICATION.md` § "Design context" for why a
 * system user is needed.
 */
export async function getSystemUserToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.expiresAt - REFRESH_BUFFER_SECONDS > now) {
    return cached.token;
  }

  // IDAM's OIDC token endpoint sits at `${issuer}/token`. Doing this from
  // config rather than calling `getOidcClient().serverMetadata()` keeps
  // this helper self-sufficient — callers (libs/ccd-client/role-writer.ts,
  // integration tests) don't need to have run `setupOidcClient()` first.
  const issuer = config.get<string>("idam.issuer");
  const tokenEndpoint = `${issuer}/token`;

  const username = config.get<string>("idam.systemUserSub");
  const password = config.get<string>("idam.systemUserPassword");
  const clientId = config.get<string>("idam.clientId");
  const clientSecret = config.get<string>("idam.clientSecret");
  const scope = config.get<string>("idam.scope");

  const body = new URLSearchParams({
    grant_type: "password",
    username,
    password,
    client_id: clientId,
    client_secret: clientSecret,
    scope
  });

  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`IDAM system-user token request failed: ${response.status} ${response.statusText} ${text}`);
  }

  const json = (await response.json()) as { access_token?: string };
  if (typeof json.access_token !== "string") {
    throw new Error("IDAM system-user token response missing access_token");
  }

  const { exp } = decodeJwt(json.access_token);
  if (typeof exp !== "number") {
    throw new Error("IDAM system-user token missing exp claim");
  }

  cached = { token: json.access_token, expiresAt: exp };
  return json.access_token;
}

/**
 * Test-only — drop the cached token so the next call hits the network.
 */
export function resetSystemUserTokenCache(): void {
  cached = undefined;
}
