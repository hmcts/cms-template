import type { Request, Response } from "express";
import type { CmsSession, CmsUser, UserType } from "../../middleware/session-user.js";
import { findStubUserByEmail, findStubUserBySub, STUB_USERS } from "./stub-users.js";

const HOLDING_PAGE: Record<UserType, string> = {
  citizen: "/apply-to-join-hmcts/start",
  solicitor: "/solicitor",
  caseworker: "/caseworker"
};

const en = {
  title: "Sign in",
  intro: "This is a stub of the IDAM hosted sign-in. Pick an identity to continue.",
  signInAs: "Sign in as"
};

const cy = {
  title: "Mewngofnodi",
  intro: "Stub o IDAM yw hwn. Dewiswch hunaniaeth i barhau.",
  signInAs: "Mewngofnodi fel"
};

export const GET = (req: Request, res: Response) => {
  const returnTo = stringParam(req.query.returnTo);
  const expectedSub = stringParam(req.query.expected_sub);
  const candidates = expectedSub ? [findStubUserBySub(expectedSub)].filter((u): u is CmsUser => u !== undefined) : STUB_USERS;

  res.render("auth/login", {
    en,
    cy,
    users: candidates,
    returnTo: returnTo ?? "",
    expectedSub: expectedSub ?? ""
  });
};

export const POST = (req: Request, res: Response) => {
  const email = stringParam(req.body?.email);
  if (!email) return res.status(400).send("email required");

  const user = findStubUserByEmail(email);
  if (!user) return res.status(400).send("unknown stub user");

  const session = req.session as CmsSession;
  session.user = user;

  const returnTo = stringParam(req.body?.returnTo);
  const target = isSafeReturnTo(returnTo) ? returnTo : HOLDING_PAGE[user.userType];
  res.redirect(302, target);
};

export function isSafeReturnTo(value: string | undefined): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  if (!value.startsWith("/")) return false;
  if (value.startsWith("//")) return false;
  if (value.startsWith("/\\")) return false;
  return true;
}

function stringParam(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) return value;
  return undefined;
}
