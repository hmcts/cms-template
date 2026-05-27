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
 * Perform a JSON request against CCD or RAS with the standard CCD
 * headers and a typed error on non-2xx. Returns the parsed JSON, or
 * undefined when the response body is empty (e.g. 204 from RAS
 * assignment creation).
 */
export async function ccdRequest<T>(
  url: string,
  init: RequestInit & { userAccessToken: string; extraHeaders?: Record<string, string> }
): Promise<T | undefined> {
  const { userAccessToken, extraHeaders = {}, ...rest } = init;
  const auth = await buildAuthHeaders(userAccessToken);

  const response = await fetch(url, {
    ...rest,
    headers: {
      ...auth,
      experimental: "true",
      Accept: "application/vnd.uk.gov.hmcts.ccd-data-store-api.case-event-creation.v2+json",
      "Content-Type": "application/json",
      ...extraHeaders
    }
  });

  if (!response.ok) {
    const body = await response.text();
    throw new CcdClientError(response.status, response.statusText, body, `${init.method ?? "GET"} ${url} → ${response.status}`);
  }

  const contentType = response.headers.get("content-type");
  if (!contentType?.includes("application/json")) {
    return undefined;
  }
  return (await response.json()) as T;
}
