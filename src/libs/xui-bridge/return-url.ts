/**
 * Build the URL XUI expects a decentralised frontend to redirect to once a
 * professional has finished a task. See the "Return Journey" section of
 * the Decentralised professional journeys PoC:
 * https://tools.hmcts.net/confluence/spaces/RRFM/pages/1923744323/Decentralised+professional+journeys
 *
 * `xuiBaseUri` is passed in (not read from `config`) so the helper stays
 * unit-testable without standing up the config layer.
 */
export function xuiCaseDetailsUrl(caseRef: string, xuiBaseUri: string): string {
  return `${xuiBaseUri}/cases/case-details/${caseRef}`;
}
