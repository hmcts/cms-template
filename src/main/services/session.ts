import type { Session } from "express-session";

export interface CmsUser {
  id: string;
  email: string;
  name: string;
  role: "citizen" | "caseworker-cms-solicitor" | "caseworker-cms";
  orgId?: string;
}

export interface CmsSession extends Session {
  user?: CmsUser;
  developerApplication?: {
    applicationId?: string;
    caseRef?: string;
    applicantName?: string;
    applicantEmail?: string;
    githubUsername?: string;
    location?: string;
    yearsExperience?: number;
    primaryLanguage?: string;
    frameworks?: string[];
    motivation?: string;
  };
}

export function getApplicationDraft(session: CmsSession) {
  session.developerApplication ??= {};
  return session.developerApplication;
}

export function clearApplicationDraft(session: CmsSession) {
  session.developerApplication = undefined;
}
