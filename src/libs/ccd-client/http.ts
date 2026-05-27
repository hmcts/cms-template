import { getS2sToken } from "#s2s";

/**
 * Build the authentication header pair that CCD and RAS both want:
 * the user's IDAM access token + the cms-template S2S token. Both
 * services need both headers on every request.
 */
export async function buildAuthHeaders(userAccessToken: string): Promise<Record<string, string>> {
  const s2s = await getS2sToken();
  return {
    Authorization: `Bearer ${userAccessToken}`,
    ServiceAuthorization: `Bearer ${s2s}`
  };
}

/**
 * A wrapped error carrying the HTTP status and response body from a CCD
 * or RAS call. Callers translate to HTTP responses or retry as they see
 * fit. Hard-fail by default — clients don't silently degrade.
 */
export class CcdClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly body: string,
    message: string
  ) {
    super(message);
    this.name = "CcdClientError";
  }
}

/**
 * Perform a JSON request with the standard auth headers (IDAM bearer
 * + S2S) and a typed error on non-2xx. Returns the parsed JSON, or
 * undefined when the response body is empty.
 *
 * Callers pass an `accept` mime to opt into the CCD V2 experimental
 * negotiation; RAS calls leave it as the default `application/json`.
 */
export async function ccdRequest<T>(
  url: string,
  init: RequestInit & {
    userAccessToken: string;
    accept?: string;
    contentType?: string;
    extraHeaders?: Record<string, string>;
  }
): Promise<T | undefined> {
  const {
    userAccessToken,
    accept = "application/json",
    contentType = "application/json",
    extraHeaders = {},
    ...rest
  } = init;
  const auth = await buildAuthHeaders(userAccessToken);

  const response = await fetch(url, {
    ...rest,
    headers: {
      ...auth,
      experimental: "true",
      Accept: accept,
      "Content-Type": contentType,
      ...extraHeaders
    }
  });

  if (!response.ok) {
    const body = await response.text();
    throw new CcdClientError(response.status, response.statusText, body, `${init.method ?? "GET"} ${url} → ${response.status}`);
  }

  const responseContentType = response.headers.get("content-type");
  if (!responseContentType?.includes("json")) {
    return undefined;
  }
  return (await response.json()) as T;
}
