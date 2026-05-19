import type { CmsUser } from "../../middleware/session-user.js";
import { stubJwt } from "./stub-jwt.js";

const idamRolesByEmail: Record<string, string[]> = {
  "citizen@dev.local": ["citizen"],
  "recruiter@dev.local": ["caseworker-cms-solicitor"],
  "hr@dev.local": ["caseworker-cms"]
};

export const STUB_USERS: readonly CmsUser[] = [
  buildStubUser("u-citizen-1", "citizen@dev.local", "Alex Citizen", "citizen"),
  buildStubUser("u-recruiter-1", "recruiter@dev.local", "Riley Recruiter", "solicitor", "ORG-DTSSE-PARTNERS"),
  buildStubUser("u-hr-1", "hr@dev.local", "Harper Reviewer", "caseworker")
];

export function findStubUserByEmail(email: string): CmsUser | undefined {
  return STUB_USERS.find((u) => u.email === email);
}

export function findStubUserBySub(sub: string): CmsUser | undefined {
  return STUB_USERS.find((u) => u.sub === sub);
}

function buildStubUser(sub: string, email: string, name: string, userType: CmsUser["userType"], orgId?: string): CmsUser {
  const idamRoles = idamRolesByEmail[email] ?? [];
  return {
    sub,
    email,
    name,
    userType,
    idamRoles,
    accessToken: stubJwt(sub, idamRoles),
    idToken: stubJwt(sub, idamRoles),
    refreshToken: "stub-refresh",
    ...(orgId !== undefined && { orgId })
  };
}
