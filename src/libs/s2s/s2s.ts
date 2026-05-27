import config from "config";
import { decodeJwt } from "jose";
import { TOTP } from "totp-generator";

interface CachedToken {
  token: string;
  expiresAt: number;
}

const REFRESH_BUFFER_SECONDS = 30;
let cached: CachedToken | undefined;

/**
 * Fetch an S2S token for cms-template. Memoised across calls within the
 * same Node process; refreshes when the JWT's `exp` claim is within
 * 30 seconds of now. Throws on any non-2xx response — callers don't
 * silently degrade.
 *
 * See `docs/ticket-5/SPECIFICATION.md` § "S2S client" for the contract.
 */
export async function getS2sToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.expiresAt - REFRESH_BUFFER_SECONDS > now) {
    return cached.token;
  }

  const url = config.get<string>("s2s.url");
  const microservice = config.get<string>("s2s.microservice");
  const secret = config.get<string>("s2s.secret");

  const { otp } = TOTP.generate(secret);

  const response = await fetch(`${url}/lease`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ microservice, oneTimePassword: otp })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`S2S lease failed: ${response.status} ${response.statusText} ${body}`);
  }

  const token = await response.text();
  const { exp } = decodeJwt(token);
  if (typeof exp !== "number") {
    throw new Error("S2S token missing exp claim");
  }

  cached = { token, expiresAt: exp };
  return token;
}

/**
 * Test-only — drop the cached token so the next call hits the network.
 */
export function resetS2sCache(): void {
  cached = undefined;
}
