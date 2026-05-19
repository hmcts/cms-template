import { describe, expect, it } from "vitest";
import { stubJwt } from "./stub-jwt.js";

describe("stubJwt", () => {
  it("should emit a three-segment token with the alg-none header", () => {
    const token = stubJwt("u-1", ["citizen"]);
    const [header, payload, sig] = token.split(".");

    expect(sig).toBe("");
    expect(JSON.parse(fromBase64Url(header))).toEqual({ alg: "none", typ: "JWT" });

    const decoded = JSON.parse(fromBase64Url(payload));
    expect(decoded.sub).toBe("u-1");
    expect(decoded.roles).toEqual(["citizen"]);
    expect(decoded.exp - decoded.iat).toBe(3600);
  });
});

function fromBase64Url(input: string): string {
  const padded = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(input.length + ((4 - (input.length % 4)) % 4), "=");
  return Buffer.from(padded, "base64").toString("utf8");
}
