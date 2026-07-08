import type { Request, Response } from "express";
import * as client from "openid-client";
import { refreshAllCaseRoles } from "#ccd-client";
import { type CmsSession, type CmsUser, deriveUserType, getOidcClient } from "#oidc";

const HOLDING_PAGE = {
  citizen: "/apply-to-join-hmcts/start",
  solicitor: "/solicitor",
  caseworker: "/caseworker"
} as const;

/**
 * OIDC authorization-code callback. Exchanges the `code` for tokens,
 * fetches the user profile, derives the canonical user type from IDAM
 * roles, persists everything on the session, and lands the user back on
 * `returnTo` (or the holding page for their type).
 */
export const GET = async (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const oidc = getOidcClient();

  const verifier = session.oidcCodeVerifier;
  const nonce = session.oidcNonce;
  if (!verifier) {
    return res.status(400).send("Missing PKCE state — restart the sign-in flow");
  }

  try {
    const callbackUrl = currentUrl(req);
    const checks: Parameters<typeof client.authorizationCodeGrant>[2] = {
      pkceCodeVerifier: verifier,
      idTokenExpected: true
    };
    if (nonce) {
      checks.expectedNonce = nonce;
    }

    const tokens = await client.authorizationCodeGrant(oidc, callbackUrl, checks);
    const { access_token, id_token, refresh_token } = tokens;
    const claims = tokens.claims();
    if (!claims || typeof claims.sub !== "string") {
      return res.status(500).send("Missing sub claim in IDAM response");
    }

    const userInfo = await client.fetchUserInfo(oidc, access_token, claims.sub);

    const idamRoles = readRoles(userInfo, claims);
    const userType = deriveUserType(idamRoles);

    const user: CmsUser = {
      sub: claims.sub,
      uid: typeof userInfo.uid === "string" ? userInfo.uid : claims.sub,
      email: typeof userInfo.email === "string" ? userInfo.email : "",
      name: typeof userInfo.name === "string" ? userInfo.name : ((userInfo.email as string) ?? "Unknown"),
      userType,
      idamRoles,
      accessToken: access_token,
      idToken: (id_token as string) ?? "",
      refreshToken: (refresh_token as string) ?? ""
    };

    session.user = user;
    const returnTo = session.returnTo;
    session.returnTo = undefined;
    session.oidcCodeVerifier = undefined;
    session.oidcNonce = undefined;

    // Populate the case-role cache from RAS once at login. Subsequent
    // requests read from the session instead of hitting RAS per request.
    try {
      await refreshAllCaseRoles(req);
    } catch (err) {
      return res.status(500).send(`Failed to load case roles: ${(err as Error).message}`);
    }

    session.save((err) => {
      if (err) {
        return res.status(500).send("Failed to persist session");
      }
      res.redirect(302, returnTo ?? HOLDING_PAGE[userType]);
    });
  } catch (err) {
    return res.status(500).send(`Authentication failed: ${(err as Error).message}`);
  }
};

function currentUrl(req: Request): URL {
  const protocol = req.protocol;
  const host = req.get("host");
  return new URL(req.originalUrl, `${protocol}://${host}`);
}

function readRoles(userInfo: client.UserInfoResponse, claims: Record<string, unknown>): string[] {
  const fromInfo = (userInfo as { roles?: unknown }).roles;
  if (Array.isArray(fromInfo) && fromInfo.every((r) => typeof r === "string")) {
    return fromInfo;
  }
  const fromClaim = claims.roles;
  if (Array.isArray(fromClaim) && fromClaim.every((r) => typeof r === "string")) {
    return fromClaim;
  }
  if (typeof fromClaim === "string") {
    return [fromClaim];
  }
  return [];
}
