import config from "config";
import type { Request, Response } from "express";
import * as client from "openid-client";
import { getOidcClient } from "../../middleware/oidc.js";
import type { CmsSession } from "../../middleware/session-user.js";

/**
 * Single-step logout: destroy the local session and forward the browser
 * to IDAM's `/o/endSession`. IDAM then redirects back to
 * `/auth/logged-out`. Honours either GET (XUI's existing /auth/logout
 * shape) or POST (our own sign-out buttons).
 *
 * When pointed at the local rse-idam-simulator the endSession endpoint
 * is advertised in discovery but returns 404 — skip the chain and land
 * the user on /auth/logged-out directly.
 */
const handler = (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const idToken = session.user?.idToken;

  const callback = currentOrigin(req);
  const target = simulatorMode() ? `${callback}/auth/logged-out` : buildEndSessionUrl(callback, idToken);

  session.destroy(() => {
    res.redirect(302, target);
  });
};

export const GET = handler;
export const POST = handler;

function buildEndSessionUrl(callback: string, idToken: string | undefined): string {
  const oidc = getOidcClient();
  return client.buildEndSessionUrl(oidc, {
    post_logout_redirect_uri: `${callback}/auth/logged-out`,
    ...(idToken ? { id_token_hint: idToken } : {})
  }).href;
}

function simulatorMode(): boolean {
  const issuer = new URL(config.get<string>("idam.issuer"));
  return issuer.protocol === "http:" && issuer.hostname === "localhost";
}

function currentOrigin(req: Request): string {
  return `${req.protocol}://${req.get("host")}`;
}
