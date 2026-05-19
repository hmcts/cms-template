import config from "config";
import type { Request, Response } from "express";
import type { CmsSession, UserType } from "../../middleware/session-user.js";

const STUB_END_SESSION_PATH = "/auth/stub-end-session";

export const POST = (req: Request, res: Response) => {
  const session = req.session as CmsSession;
  const userType = session.user?.userType;
  const idToken = session.user?.idToken ?? "";

  session.user = undefined;

  const useStub = config.get<boolean>("idam.useStub");
  if (useStub) {
    return res.redirect(302, STUB_END_SESSION_PATH);
  }

  res.redirect(302, productionLogoutUrl(userType, idToken));
};

export function productionLogoutUrl(userType: UserType | undefined, idToken: string): string {
  if (userType === "solicitor" || userType === "caseworker") {
    return `${config.get<string>("xui.baseUri")}/auth/logout`;
  }
  const idamWebPublicUri = config.get<string>("idam.webPublicUri");
  const params = new URLSearchParams({
    id_token_hint: idToken,
    post_logout_redirect_uri: "/auth/logged-out"
  });
  return `${idamWebPublicUri}/o/endSession?${params.toString()}`;
}
