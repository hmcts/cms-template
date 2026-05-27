import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { CmsSession } from "../../oidc/session-user.js";

const AUTH_FLOW_PATHS = new Set(["/login", "/logout", "/logged-out"]);

/**
 * Implements the "Identity Consistency" check from the Decentralised
 * professional journeys PoC. XUI deep-links to this service with an
 * `expected_sub` query param carrying the IDAM user id. If the current
 * session belongs to a different user, we clear it and bounce to login —
 * the user picks the right identity (or re-authenticates against IDAM in
 * production) and lands back on the original URL.
 *
 * No-op when `expected_sub` is absent. Mounted globally after `setUser()`
 * so any URL XUI might link into is covered.
 */
export function validateExpectedSub(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    // The login flow itself drives the redirect chain; bouncing here would
    // loop forever when expected_sub is present in the URL and the user is
    // anonymous.
    if (AUTH_FLOW_PATHS.has(req.path)) {
      return next();
    }

    const raw = req.query.expected_sub;
    const expectedSub = Array.isArray(raw) ? raw[0] : raw;
    if (typeof expectedSub !== "string" || expectedSub.length === 0) {
      return next();
    }

    if (req.user?.sub === expectedSub) {
      return next();
    }

    const session = req.session as CmsSession;
    session.user = undefined;
    req.user = undefined;

    const returnTo = stripQueryParam(req.originalUrl, "expected_sub");
    const params = new URLSearchParams({ returnTo, expected_sub: expectedSub });
    res.redirect(302, `/login?${params.toString()}`);
  };
}

function stripQueryParam(originalUrl: string, name: string): string {
  const [pathname, search = ""] = originalUrl.split("?");
  if (!search) return pathname;
  const params = new URLSearchParams(search);
  params.delete(name);
  const remaining = params.toString();
  return remaining ? `${pathname}?${remaining}` : pathname;
}
