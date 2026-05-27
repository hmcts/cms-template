import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getS2sToken, resetS2sCache } from "./s2s.js";

vi.mock("totp-generator", () => ({
  TOTP: { generate: () => ({ otp: "123456", expires: 0 }) }
}));

const SECRET = new TextEncoder().encode("test-signing-key-must-be-long-enough");

async function makeJwt(expSecondsFromNow: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(Math.floor(Date.now() / 1000) + expSecondsFromNow)
    .sign(SECRET);
}

describe("getS2sToken", () => {
  beforeEach(() => {
    resetS2sCache();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should POST to /lease with microservice + TOTP and return the JWT", async () => {
    const jwt = await makeJwt(3600);
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      text: async () => jwt
    });

    const token = await getS2sToken();

    expect(token).toBe(jwt);
    expect(global.fetch).toHaveBeenCalledOnce();
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toMatch(/\/lease$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ microservice: "cms_template", oneTimePassword: "123456" });
  });

  it("should reuse the cached token when exp is still well in the future", async () => {
    const jwt = await makeJwt(3600);
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, text: async () => jwt });

    await getS2sToken();
    await getS2sToken();
    await getS2sToken();

    expect(global.fetch).toHaveBeenCalledOnce();
  });

  it("should refresh when the cached token is within the 30s expiry buffer", async () => {
    const expiringSoon = await makeJwt(10);
    const fresh = await makeJwt(3600);
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce({ ok: true, text: async () => expiringSoon })
      .mockResolvedValueOnce({ ok: true, text: async () => fresh });

    expect(await getS2sToken()).toBe(expiringSoon);
    expect(await getS2sToken()).toBe(fresh);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("should throw with a clear error on non-2xx", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      text: async () => "bad otp"
    });

    await expect(getS2sToken()).rejects.toThrow(/S2S lease failed: 401 Unauthorized bad otp/);
  });

  it("should throw when the JWT has no exp claim", async () => {
    const noExp = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).sign(SECRET);
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, text: async () => noExp });

    await expect(getS2sToken()).rejects.toThrow(/missing exp claim/);
  });
});
