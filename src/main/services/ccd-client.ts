export interface CreateCaseInput {
  caseTypeId: string;
  jurisdictionId: string;
  data: Record<string, unknown>;
}

export interface CaseShellPatch {
  state?: string;
  applicantName?: string;
  applicantEmail?: string;
  dateSubmitted?: string;
  [field: string]: unknown;
}

export interface SearchQuery {
  caseTypeId: string;
  state?: string;
  orgId?: string;
  submittedById?: string;
}

export interface CaseSummary {
  caseRef: string;
  state: string;
  applicantName?: string;
  applicantEmail?: string;
  dateSubmitted?: string;
}

const NOT_IMPLEMENTED = "ccd-client not implemented — see src/ccd-client/README.md";

export async function createCase(_input: CreateCaseInput): Promise<{ caseRef: string }> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function updateCaseShell(_caseRef: string, _patch: CaseShellPatch): Promise<void> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function searchCases(_query: SearchQuery): Promise<CaseSummary[]> {
  throw new Error(NOT_IMPLEMENTED);
}

export async function getCase(_caseRef: string): Promise<CaseSummary> {
  throw new Error(NOT_IMPLEMENTED);
}
