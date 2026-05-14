// TODO: DELETE
// Placeholder. The DeveloperApplication model has been removed in favour of
// the case-scoped schema (Case, Application, Applicant, ...). The citizen,
// solicitor, and caseworker journeys are rebuilt in tickets 6+ against the
// new schema and `withCase()`. The signatures here are kept so the legacy
// page handlers still compile — they throw at runtime.

const NOT_IMPLEMENTED = "developer-application-service was retired in ticket 1; rebuild this journey against the new schema";

export interface ApplicationDraft {
  applicantName?: string;
  applicantEmail?: string;
  githubUsername?: string;
  location?: string;
  yearsExperience?: number;
  primaryLanguage?: string;
  frameworks?: string[];
  motivation?: string;
}

export async function createDraft(_submittedById: string | undefined): Promise<{ id: string; caseRef: string | null }> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function updateDraft(_applicationId: string, _patch: ApplicationDraft): Promise<void> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function submit(_applicationId: string): Promise<void> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function recordDecision(_applicationId: string, _decision: "Approved" | "Rejected", _notes: string): Promise<void> {
  throw new Error(NOT_IMPLEMENTED);
}

export interface LegacyApplicationRow {
  id: string;
  caseRef: string | null;
  state: string;
  applicantName: string | null;
  applicantEmail: string | null;
  githubUsername: string | null;
  location: string | null;
  yearsExperience: number | null;
  primaryLanguage: string | null;
  frameworks: string[];
  motivation: string | null;
  reviewerNotes: string | null;
  reviewerDecision: string | null;
  submittedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export async function findById(_applicationId: string): Promise<LegacyApplicationRow | null> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function findByCaseRef(_caseRef: string): Promise<LegacyApplicationRow | null> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function listForState(_state: string): Promise<LegacyApplicationRow[]> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function listSubmittedBy(_submittedById: string): Promise<LegacyApplicationRow[]> {
  throw new Error(NOT_IMPLEMENTED);
}
