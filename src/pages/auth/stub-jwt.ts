/**
 * Mints an unsigned JWT (`alg: none`) that looks enough like an IDAM token
 * to satisfy downstream code paths that decode but do not verify it. The
 * production OIDC client will issue real signed JWTs; this helper exists
 * so dev-mode session shape matches production session shape.
 */
export function stubJwt(sub: string, roles: string[]): string {
  const header = base64url(JSON.stringify({ alg: "none", typ: "JWT" }));
  const iat = Math.floor(Date.now() / 1000);
  const payload = base64url(JSON.stringify({ sub, roles, iat, exp: iat + 3600 }));
  return `${header}.${payload}.`;
}

function base64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
