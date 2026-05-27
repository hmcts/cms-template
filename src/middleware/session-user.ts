import type { Session } from "express-session";

export function deriveUserType(idamRoles: string[]): UserType {
  if (idamRoles.includes("caseworker-cms-solicitor")) return "solicitor";
  if (idamRoles.includes("caseworker-cms")) return "caseworker";
  if (idamRoles.includes("citizen")) return "citizen";
  throw new Error(`Unsupported IDAM role list: ${JSON.stringify(idamRoles)}`);
}

export type UserType = "citizen" | "solicitor" | "caseworker";

export interface CmsUser {
  sub: string;
  email: string;
  name: string;
  userType: UserType;
  idamRoles: string[];
  accessToken: string;
  idToken: string;
  refreshToken: string;
  orgId?: string;
}

export interface CmsSession extends Session {
  user?: CmsUser;
  returnTo?: string;
  // OIDC handshake state — written by /auth/login, consumed (and cleared)
  // by /oauth2/callback.
  oidcCodeVerifier?: string;
  oidcNonce?: string;
}
