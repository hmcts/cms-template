import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSystemUserToken, resetSystemUserTokenCache } from "./system-user.js";

vi.mock("./client.js", () => ({
  getOidcClient: () => ({
    serverMetadata: () => ({ token_endpoint: "http://idam.test/o/token" })
  })
}));

async function makeJwtPayload(expSecondsFromNow: number): Promise<string> {
  const { SignJWT } = await import("jose");
  const secret = new TextEncoder().encode("test-signing-key-must-be-long-enough");
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(Math.floor(Date.now() / 1000) + expSecondsFromNow)
    .sign(secret);
}

describe("getSystemUserToken", () => {
  beforeEach(() => {
    resetSystemUserTokenCache();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should POST password-grant params to the IDAM token endpoint", async () => {
    const jwt = await makeJwtPayload(3600);
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: jwt })
    });

    const token = await getSystemUserToken();

    expect(token).toBe(jwt);
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("http://idam.test/o/token");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    const params = new URLSearchParams(init.body as URLSearchParams);
    expect(params.get("grant_type")).toBe("password");
    expect(params.get("client_id")).toBe("cms-template");
    expect(params.get("scope")).toBe("openid profile roles");
  });

  it("should reuse the cached token when exp is still well in the future", async () => {
    const jwt = await makeJwtPayload(3600);
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, json: async () => ({ access_token: jwt }) });

    await getSystemUserToken();
    await getSystemUserToken();

    expect(global.fetch).toHaveBeenCalledOnce();
  });

  it("should refresh when the cached token is within the 30s expiry buffer", async () => {
    const expiringSoon = await makeJwtPayload(10);
    const fresh = await makeJwtPayload(3600);
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: expiringSoon }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: fresh }) });

    expect(await getSystemUserToken()).toBe(expiringSoon);
    expect(await getSystemUserToken()).toBe(fresh);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("should throw with a clear error on non-2xx", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      text: async () => '{"error":"invalid_grant"}'
    });

    await expect(getSystemUserToken()).rejects.toThrow(/IDAM system-user token request failed: 401 Unauthorized/);
  });
});
